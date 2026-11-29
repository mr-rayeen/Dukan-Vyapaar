import React, { useState, useMemo } from 'react';
import { Bill, Expense } from '../../types';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import { getLocalDateKey, formatDateGroupHeader } from '../../utils/dateUtils';
import {
  X,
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
  onViewBill,
  onOpenCustomerLedger,
  onOpenBreakdownMode,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'daywise' | 'bills'>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});

  React.useEffect(() => {
    setCollapsedDates({});
  }, [activeTab]);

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

    bills.forEach((b) => {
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

      if (b.payments && b.payments.length > 0) {
        b.payments.forEach((p) => {
          const pTime = p.createdAt || p.date || b.updatedAt || b.createdAt;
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
        const payDay = getOrInitDay(sTime);
        payDay.udharRecovered += b.totalAmount;
        payDay.totalCollected += b.totalAmount;
        udharRecoveredCash += b.totalAmount;
      }
    });

    let totalExpenses = 0;
    let cashExpenses = 0;
    let upiExpenses = 0;
    expenses.forEach((e) => {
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

    const totalCashReceived = directCashTotal + udharRecoveredCash;
    const totalUpiReceived = directUpiTotal + udharRecoveredUpi;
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
  }, [bills, expenses]);

  const filteredBills = useMemo(() => {
    const sorted = [...bills].sort(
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
  }, [bills, searchQuery, lang]);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Banner */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-4 text-white shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-300 block">
                {lang === 'hi'
                  ? 'दुकान हिसाब-किताब संपूर्ण विवरण'
                  : 'Store Reports & Khata Full Summary'}
              </span>
              <h3 className="text-2xl font-black tracking-tight mt-0.5">
                ₹{metrics.totalSales.toLocaleString('en-IN')}
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {bills.length} {lang === 'hi' ? 'कुल बिल' : 'Total Bills'} •{' '}
                {lang === 'hi' ? 'कुल वसूली:' : 'Collected:'} ₹
                {metrics.totalMoneyCollected.toLocaleString('en-IN')} •{' '}
                {lang === 'hi' ? 'खर्च:' : 'Exp:'} ₹
                {metrics.totalExpenses.toLocaleString('en-IN')}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Net Cash-in-Hand Highlight */}
          <div className="mt-3 p-2.5 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-emerald-300 uppercase block">
                {lang === 'hi'
                  ? 'खर्च काटकर शुद्ध जमा राशि (Net Collection)'
                  : 'Net Collection (After All Expenses)'}
              </span>
              <span className="text-[10px] text-slate-300">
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
              {lang === 'hi' ? 'सभी बिल' : 'All Bills'} ({bills.length})
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
          {activeTab === 'overview' && (
            <>
              {/* 1. Sales Split: App Bills vs Old Pad Bills */}
              <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 uppercase flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      {lang === 'hi' ? 'कुल बिलिंग विवरण (Total Billed)' : 'Total Billed Sales Breakdown'}
                    </span>
                  </span>
                  <span className="font-black text-slate-900 dark:text-white">
                    ₹{metrics.totalSales.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
                    <span className="text-[10px] font-bold text-slate-500 block">
                      {lang === 'hi' ? 'ऐप बिक्री बिल (App Bills)' : 'App Sale Bills'}
                    </span>
                    <span className="text-sm font-black text-slate-900 dark:text-white block mt-0.5">
                      ₹{metrics.appBillsSales.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[10px] text-slate-400 font-semibold">
                      {metrics.appBillsCount} {lang === 'hi' ? 'बिल' : 'Bills'}
                    </span>
                  </div>

                  <div className="bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-2.5">
                    <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                      <BookOpen className="w-3 h-3" />
                      <span>{lang === 'hi' ? 'पैड उधार बिल (Old Pad)' : 'Old Pad Udhar Bills'}</span>
                    </span>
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
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenBreakdownMode) {
                      onClose();
                      onOpenBreakdownMode('cash');
                    }
                  }}
                  className="text-left p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 hover:border-emerald-500 transition space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black text-emerald-800 dark:text-emerald-300 uppercase">
                      {lang === 'hi' ? 'कुल नकद (CASH)' : 'TOTAL CASH'}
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
                </button>

                {/* UPI */}
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenBreakdownMode) {
                      onClose();
                      onOpenBreakdownMode('upi');
                    }
                  }}
                  className="text-left p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 hover:border-blue-500 transition space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black text-blue-800 dark:text-blue-300 uppercase">
                      {lang === 'hi' ? 'कुल ऑनलाइन (UPI)' : 'TOTAL UPI'}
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
                </button>

                {/* PENDING UDHAR */}
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenBreakdownMode) {
                      onClose();
                      onOpenBreakdownMode('udhar');
                    }
                  }}
                  className="text-left p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 hover:border-amber-500 transition space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black text-amber-800 dark:text-amber-300 uppercase">
                      {lang === 'hi' ? 'बाकी उधार (UDHAR DUE)' : 'PENDING UDHAR'}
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
                </button>

                {/* UDHAR JAMA */}
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenBreakdownMode) {
                      onClose();
                      onOpenBreakdownMode('jama');
                    }
                  }}
                  className="text-left p-3 rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 hover:border-teal-500 transition space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black text-teal-800 dark:text-teal-300 uppercase">
                      {lang === 'hi' ? 'उधार वसूली (JAMA)' : 'UDHAR RECOVERED'}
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
                </button>
              </div>

              {/* 3. Expenses & Net Balance Summary Card */}
              <div className="bg-rose-50/60 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-800/80 rounded-2xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black text-rose-800 dark:text-rose-300 uppercase flex items-center gap-1.5">
                    <ReceiptText className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'hi' ? 'दुकान खर्च (Shop Expenses)' : 'Total Shop Expenses'}
                    </span>
                  </span>
                  <span className="text-sm font-black text-rose-600 dark:text-rose-400">
                    -₹{metrics.totalExpenses.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 font-semibold">
                  <span>
                    {expenses.length} {lang === 'hi' ? 'खर्च एंट्री' : 'Expense Entries'}
                  </span>
                  <span>
                    Cash Exp: ₹{metrics.cashExpenses.toLocaleString('en-IN')} • UPI Exp: ₹
                    {metrics.upiExpenses.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="pt-2 border-t border-rose-200/80 dark:border-rose-800/60 flex items-center justify-between">
                  <span className="font-extrabold text-slate-800 dark:text-slate-200">
                    {lang === 'hi'
                      ? 'खर्च काटकर शुद्ध बिक्री (Net Sales - Exp):'
                      : 'Net Billed Sales After Expense:'}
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
                  <span className="text-[10px] font-bold text-slate-500 uppercase">
                    {lang === 'hi' ? 'तारीख पर टैप करके बिल खोलें/बंद करें' : 'Tap date to expand/collapse bills'}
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
                <div className="p-8 text-center text-slate-400 font-bold">
                  {lang === 'hi' ? 'कोई रिकॉर्ड उपलब्ध नहीं है।' : 'No daily records found.'}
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
                                    onClose();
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
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-7 py-1.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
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
                      className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition"
                    >
                      {lang === 'hi' ? 'सब खोलें' : 'Expand'}
                    </button>
                    <button
                      type="button"
                      onClick={collapseAllDates}
                      className="px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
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
                                  onClose();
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
                                        onClose();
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
    </div>
  );
};
