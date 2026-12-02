import React, { useState, useMemo } from 'react';
import { Bill, Expense } from '../../types';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import { getNetContraCashDelta, getStoredPaymentTransfers } from '../../utils/storage';
import { InfoTooltipBubble } from '../common/InfoTooltipBubble';
import {
  X,
  Calendar,
  Wallet,
  ReceiptText,
  ArrowDownRight,
  ChevronDown,
  ChevronUp,
  Search,
  CheckCircle2,
} from 'lucide-react';

interface TotalCollectionDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  bills: Bill[];
  expenses: Expense[];
  lang: 'hi' | 'en';
  onOpenCustomerLedger?: (name: string, phone?: string) => void;
}

interface DayPaymentEntry {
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
  isPadBill: boolean;
}

export const TotalCollectionDetailModal: React.FC<TotalCollectionDetailModalProps> = ({
  isOpen,
  onClose,
  bills,
  expenses,
  lang,
  onOpenCustomerLedger,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedDateKeys, setExpandedDateKeys] = useState<Record<string, boolean>>({});

  const summary = useMemo(() => {
    let directCashTotal = 0;
    let directUpiTotal = 0;
    let udharCashTotal = 0;
    let udharUpiTotal = 0;

    const allPayments: DayPaymentEntry[] = [];

    bills.forEach((b) => {
      const isPad = Boolean(b.isOldPadBill || b.noStockDeduction);

      // 1. Part payments / Udhar recoveries
      if (b.payments && b.payments.length > 0) {
        b.payments.forEach((p, idx) => {
          const pTime = p.createdAt || p.date || b.updatedAt || b.createdAt;
          const method = p.paymentMethod === 'upi' ? 'upi' : 'cash';
          if (method === 'cash') {
            udharCashTotal += p.amount;
          } else {
            udharUpiTotal += p.amount;
          }
          allPayments.push({
            id: p.id || `pay-${b.id}-${idx}`,
            billId: p.billId || b.id,
            billNumber: p.billNumber || b.billNumber,
            customerName: p.customerName || b.customerName || 'Cash Customer',
            customerPhone: p.customerPhone || b.customerPhone,
            amount: p.amount,
            paymentMethod: method,
            notes:
              p.notes ||
              (lang === 'hi' ? 'उधार वसूली (Udhar Jama)' : 'Udhar Part Payment'),
            timestamp: pTime,
            isUdharCollection: true,
            isPadBill: isPad,
          });
        });
      } else if (b.paymentMethod === 'udhar' && b.isUdharPaid) {
        const sTime = b.updatedAt || b.createdAt;
        udharCashTotal += b.totalAmount;
        allPayments.push({
          id: `settled-${b.id}`,
          billId: b.id,
          billNumber: b.billNumber,
          customerName: b.customerName || 'Cash Customer',
          customerPhone: b.customerPhone,
          amount: b.totalAmount,
          paymentMethod: 'cash',
          notes: lang === 'hi' ? 'पूर्ण उधार चुकता' : 'Full Udhar Settled',
          timestamp: sTime,
          isUdharCollection: true,
          isPadBill: isPad,
        });
      }

      // 2. Direct Cash or UPI sale bills
      if (b.paymentMethod === 'cash' || b.paymentMethod === 'upi') {
        const method = b.paymentMethod === 'upi' ? 'upi' : 'cash';
        if (method === 'cash') {
          directCashTotal += b.totalAmount;
        } else {
          directUpiTotal += b.totalAmount;
        }
        if (!b.payments || b.payments.length === 0) {
          allPayments.push({
            id: `direct-${b.id}`,
            billId: b.id,
            billNumber: b.billNumber,
            customerName: b.customerName || 'Cash Customer',
            customerPhone: b.customerPhone,
            amount: b.totalAmount,
            paymentMethod: method,
            notes:
              lang === 'hi'
                ? `सीधी बिल पेमेंट (${method.toUpperCase()})`
                : `Direct Bill Payment (${method.toUpperCase()})`,
            timestamp: b.createdAt,
            isUdharCollection: false,
            isPadBill: false,
          });
        }
      }
    });

    // Group payments and expenses by calendar date (YYYY-MM-DD)
    const dayMap = new Map<
      string,
      {
        dateKey: string;
        dateObj: Date;
        payments: DayPaymentEntry[];
        dayExpenses: Expense[];
        grossReceived: number;
        directReceived: number;
        udharReceived: number;
        cashReceived: number;
        upiReceived: number;
        expenseTotal: number;
        netAfterExpense: number;
      }
    >();

    const getDayEntry = (isoStr: string) => {
      const d = new Date(isoStr);
      const valid = isNaN(d.getTime()) ? new Date() : d;
      const dateKey = `${valid.getFullYear()}-${String(valid.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(valid.getDate()).padStart(2, '0')}`;
      const existing = dayMap.get(dateKey);
      if (existing) return existing;
      const entry = {
        dateKey,
        dateObj: valid,
        payments: [],
        dayExpenses: [],
        grossReceived: 0,
        directReceived: 0,
        udharReceived: 0,
        cashReceived: 0,
        upiReceived: 0,
        expenseTotal: 0,
        netAfterExpense: 0,
      };
      dayMap.set(dateKey, entry);
      return entry;
    };

    allPayments.forEach((pay) => {
      const group = getDayEntry(pay.timestamp);
      group.payments.push(pay);
      group.grossReceived += pay.amount;
      if (pay.isUdharCollection) {
        group.udharReceived += pay.amount;
      } else {
        group.directReceived += pay.amount;
      }
      if (pay.paymentMethod === 'cash') {
        group.cashReceived += pay.amount;
      } else {
        group.upiReceived += pay.amount;
      }
    });

    let totalExpenses = 0;
    let cashExpenses = 0;
    let upiExpenses = 0;
    expenses.forEach((exp) => {
      totalExpenses += exp.amount;
      if (exp.paymentMethod === 'upi') {
        upiExpenses += exp.amount;
      } else {
        cashExpenses += exp.amount;
      }
      const group = getDayEntry(exp.date || exp.createdAt);
      group.dayExpenses.push(exp);
      group.expenseTotal += exp.amount;
    });

    const dayGroups = Array.from(dayMap.values()).map((g) => {
      g.payments.sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      g.dayExpenses.sort(
        (a, b) =>
          new Date(b.date || b.createdAt).getTime() -
          new Date(a.date || a.createdAt).getTime()
      );
      g.netAfterExpense = g.grossReceived - g.expenseTotal;
      return g;
    });

    // Sort newest date first
    dayGroups.sort((a, b) => b.dateKey.localeCompare(a.dateKey));

    const contraCashDelta = getNetContraCashDelta(getStoredPaymentTransfers());
    const directTotal = directCashTotal + directUpiTotal;
    const udharTotal = udharCashTotal + udharUpiTotal;
    const grossTotalReceived = directTotal + udharTotal;
    const totalCash = directCashTotal + udharCashTotal + contraCashDelta;
    const totalUpi = directUpiTotal + udharUpiTotal - contraCashDelta;
    const netTotalAfterExpenses = grossTotalReceived - totalExpenses;

    return {
      directCashTotal,
      directUpiTotal,
      udharCashTotal,
      udharUpiTotal,
      directTotal,
      udharTotal,
      grossTotalReceived,
      totalCash,
      totalUpi,
      totalExpenses,
      cashExpenses,
      upiExpenses,
      netTotalAfterExpenses,
      dayGroups,
    };
  }, [bills, expenses, lang]);

  const filteredDayGroups = useMemo(() => {
    if (!searchQuery.trim()) return summary.dayGroups;
    return summary.dayGroups.filter((g) => {
      const dateStr = g.dateObj
        .toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
        .toLowerCase();
      if (matchesSpaceInsensitive(searchQuery, dateStr, g.dateKey)) return true;
      const hasMatchingPayment = g.payments.some((p) =>
        matchesSpaceInsensitive(
          searchQuery,
          p.customerName,
          p.customerPhone,
          p.billNumber,
          p.notes
        )
      );
      const hasMatchingExpense = g.dayExpenses.some((e) =>
        matchesSpaceInsensitive(searchQuery, e.title, e.category, e.notes)
      );
      return hasMatchingPayment || hasMatchingExpense;
    });
  }, [summary.dayGroups, searchQuery]);

  if (!isOpen) return null;

  const todayKey = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  })();

  const yesterdayKey = (() => {
    const y = new Date(Date.now() - 86400000);
    return `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(
      y.getDate()
    ).padStart(2, '0')}`;
  })();

  const formatDateLabel = (dateKey: string, dateObj: Date) => {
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
      return lang === 'hi' ? `कल (Yesterday) • ${formatted}` : `Yesterday • ${formatted}`;
    }
    return `${formatted} (${weekday})`;
  };

  const toggleDateExpanded = (dateKey: string) => {
    setExpandedDateKeys((prev) => ({
      ...prev,
      [dateKey]: !prev[dateKey],
    }));
  };

  const expandAllDates = () => {
    const next: Record<string, boolean> = {};
    filteredDayGroups.forEach((d) => {
      next[d.dateKey] = true;
    });
    setExpandedDateKeys(next);
  };

  const collapseAllDates = () => {
    const next: Record<string, boolean> = {};
    filteredDayGroups.forEach((d) => {
      next[d.dateKey] = false;
    });
    setExpandedDateKeys(next);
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
        {/* Top Summary Banner */}
        <div className="bg-gradient-to-r from-teal-800 via-emerald-800 to-slate-900 p-4 text-white shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal-200">
                  {lang === 'hi'
                    ? 'कुल प्राप्त पेमेंट व रोज़ का खर्च काटकर हिसाब'
                    : 'Total Received Payment & Day-wise Net After Expense'}
                </span>
                <InfoTooltipBubble
                  titleHi="कुल प्राप्त पेमेंट (Total Received Payment)"
                  titleEn="Total Received Payment Summary"
                  descHi="सीधे नकद व UPI बिलों से आई रकम और उधार खातों से वसूल हुई रकम का कुल जोड़। नीचे हर दिन का खर्च काटकर शुद्ध बचत भी दिखती है।"
                  descEn="Total money received across all direct Cash/UPI sale bills and Udhar recoveries, with daily shop expenses deducted."
                  lang={lang}
                  variant="light"
                  align="left"
                />
              </div>
              <h3 className="text-2xl font-black tracking-tight mt-0.5">
                ₹{summary.grossTotalReceived.toLocaleString('en-IN')}
              </h3>
              <div className="text-[11px] text-teal-100 mt-0.5 flex items-center gap-1.5 flex-wrap">
                <span>
                  {lang === 'hi' ? 'सीधे बिल:' : 'Direct:'} ₹
                  {summary.directTotal.toLocaleString('en-IN')}
                </span>
                <span>•</span>
                <span className="text-orange-300 font-bold">
                  {lang === 'hi' ? 'उधार वसूली:' : 'Udhar Jama:'} ₹
                  {summary.udharTotal.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 3-Column Overall Calculation: Total Received - Total Expense = Net Bachat */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/15 text-center">
            <div className="bg-black/25 p-2 rounded-xl">
              <div className="flex items-center justify-center gap-1">
                <span className="text-[9px] text-teal-200 font-bold uppercase">
                  {lang === 'hi' ? 'कुल पेमेंट आई' : 'Total Received'}
                </span>
                <InfoTooltipBubble
                  titleHi="कुल पेमेंट आई (Gross Received)"
                  titleEn="Gross Money Received"
                  descHi="ग्राहकों से नकद और UPI दोनों माध्यमों से मिली कुल रकम (खर्च घटाने से पहले)।"
                  descEn="Total Cash and UPI received from customers before subtracting expenses."
                  lang={lang}
                  variant="light"
                  align="left"
                />
              </div>
              <span className="text-xs font-black text-emerald-300">
                +₹{summary.grossTotalReceived.toLocaleString('en-IN')}
              </span>
              <span className="text-[9px] text-white/70 block mt-0.5">
                Cash: ₹{summary.totalCash.toLocaleString('en-IN')}
              </span>
            </div>

            <div className="bg-rose-950/60 border border-rose-400/40 p-2 rounded-xl">
              <div className="flex items-center justify-center gap-1">
                <span className="text-[9px] text-rose-200 font-bold uppercase">
                  {lang === 'hi' ? 'कुल दुकान खर्च' : 'Total Expense'}
                </span>
                <InfoTooltipBubble
                  titleHi="कुल दुकान खर्च (Total Shop Expenses)"
                  titleEn="Total Shop Expenses"
                  descHi="दुकान के रोज़ के खर्च (भाड़ा, चाय-पानी, बिजली आदि) जो कुल प्राप्त पेमेंट में से घटाए गए हैं।"
                  descEn="All daily shop expenses deducted from your received payments."
                  lang={lang}
                  variant="light"
                  align="center"
                />
              </div>
              <span className="text-xs font-black text-rose-300">
                -₹{summary.totalExpenses.toLocaleString('en-IN')}
              </span>
              <span className="text-[9px] text-rose-200/80 block mt-0.5">
                {expenses.length} {lang === 'hi' ? 'खर्च' : 'Entries'}
              </span>
            </div>

            <div className="bg-emerald-500/25 border-2 border-emerald-300/70 p-2 rounded-xl">
              <div className="flex items-center justify-center gap-1">
                <span className="text-[9px] text-emerald-100 font-black uppercase">
                  {lang === 'hi' ? 'खर्च काटकर शुद्ध' : 'Net After Exp'}
                </span>
                <InfoTooltipBubble
                  titleHi="खर्च काटकर शुद्ध बचत (Net After Expense)"
                  titleEn="Net Collection After Expenses"
                  descHi="कुल प्राप्त पेमेंट में से दुकान का कुल खर्च घटाने के बाद आपके पास बची शुद्ध रकम।"
                  descEn="Net cash & bank collection left after subtracting all shop expenses from total received payments."
                  lang={lang}
                  variant="light"
                  align="right"
                />
              </div>
              <span className="text-xs font-black text-white">
                ₹{summary.netTotalAfterExpenses.toLocaleString('en-IN')}
              </span>
              <span className="text-[9px] text-emerald-200 block mt-0.5">
                UPI: ₹{summary.totalUpi.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>

        {/* Search Input & Expand/Collapse Buttons */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 shrink-0 flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'तारीख, ग्राहक का नाम या खर्च खोजें...'
                  : 'Search date, customer name, or expense...'
              }
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-7 py-1.5 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-teal-500"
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

          {filteredDayGroups.length > 0 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={expandAllDates}
                className="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-teal-400 transition"
              >
                {lang === 'hi' ? 'सब खोलें' : 'Expand'}
              </button>
              <button
                type="button"
                onClick={collapseAllDates}
                className="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
              >
                {lang === 'hi' ? 'सब बंद' : 'Collapse'}
              </button>
            </div>
          )}
        </div>

        {/* Day-wise List (Each Day Shows Received Payment - Day's Expense = Day's Net Collection) */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 uppercase tracking-wide flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-teal-600" />
              <span>
                {lang === 'hi'
                  ? 'दिन अनुसार पेमेंट (रोज़ का खर्च काटकर)'
                  : 'Day-wise Payment (Minus Per-Day Expense)'}
              </span>
              <InfoTooltipBubble
                titleHi="दिन अनुसार पेमेंट (Day-wise Net Collection)"
                titleEn="Day-wise Payment Minus Expense"
                descHi="किस तारीख को कुल कितनी पेमेंट आई और उस दिन का दुकान खर्च काटकर कितना शुद्ध पैसा बचा — उसका प्रति-दिन का पूरा हिसाब।"
                descEn="Per-day breakdown showing how much money came in on each date and the net balance left after cutting that day's expenses."
                lang={lang}
                align="left"
              />
            </span>
            <span className="text-[10px] font-bold text-slate-400">
              {filteredDayGroups.length} {lang === 'hi' ? 'दिन' : 'Days'}
            </span>
          </div>

          {filteredDayGroups.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-400 font-bold">
              {lang === 'hi' ? 'कोई पेमेंट या खर्च रिकॉर्ड नहीं मिला।' : 'No payment or expense records found.'}
            </div>
          ) : (
            filteredDayGroups.map((day) => {
              // Expanded by default unless explicitly set to false
              const isExpanded =
                expandedDateKeys[day.dateKey] !== undefined
                  ? expandedDateKeys[day.dateKey]
                  : true;

              return (
                <div
                  key={day.dateKey}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden shadow-2xs"
                >
                  {/* Day Header Bar */}
                  <button
                    type="button"
                    onClick={() => toggleDateExpanded(day.dateKey)}
                    className="w-full bg-gradient-to-r from-teal-900 to-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="w-4 h-4 text-teal-300 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-xs font-black block truncate">
                          {formatDateLabel(day.dateKey, day.dateObj)}
                        </span>
                        <span className="text-[10px] text-teal-200 font-semibold">
                          {day.payments.length}{' '}
                          {lang === 'hi' ? 'पेमेंट' : 'Payments'} •{' '}
                          {day.dayExpenses.length}{' '}
                          {lang === 'hi' ? 'खर्च' : 'Expenses'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <span className="text-[9px] font-bold text-teal-200 uppercase block">
                          {lang === 'hi' ? 'खर्च काटकर बचा' : 'Net After Exp'}
                        </span>
                        <span
                          className={`text-xs font-black ${
                            day.netAfterExpense >= 0 ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          ₹{day.netAfterExpense.toLocaleString('en-IN')}
                        </span>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-teal-200" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-teal-200" />
                      )}
                    </div>
                  </button>

                  {/* Day Summary Formula Strip: Payment Received - Expense = Net */}
                  <div className="p-2.5 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-slate-800">
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-900/70 rounded-xl p-2">
                        <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
                          {lang === 'hi' ? 'कुल पेमेंट आई' : 'Received Pay'}
                        </span>
                        <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                          +₹{day.grossReceived.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[9px] text-slate-400 block mt-0.5">
                          Cash: ₹{day.cashReceived.toLocaleString('en-IN')} • UPI: ₹
                          {day.upiReceived.toLocaleString('en-IN')}
                        </span>
                      </div>

                      <div className="bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-900/70 rounded-xl p-2">
                        <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
                          {lang === 'hi' ? 'उस दिन का खर्च' : 'Day Expense'}
                        </span>
                        <span className="text-xs font-black text-rose-600 dark:text-rose-400">
                          -₹{day.expenseTotal.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[9px] text-slate-400 block mt-0.5">
                          {day.dayExpenses.length}{' '}
                          {lang === 'hi' ? 'खर्च कटे' : 'Expenses Cut'}
                        </span>
                      </div>

                      <div
                        className={`rounded-xl p-2 border-2 ${
                          day.netAfterExpense >= 0
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-600'
                            : 'bg-rose-50 dark:bg-rose-950/50 border-rose-400 dark:border-rose-600'
                        }`}
                      >
                        <span className="text-[9px] font-black text-slate-700 dark:text-slate-200 uppercase block">
                          {lang === 'hi' ? 'शुद्ध बचत (Net)' : 'Net Balance'}
                        </span>
                        <span
                          className={`text-xs font-black ${
                            day.netAfterExpense >= 0
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          ₹{day.netAfterExpense.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[9px] text-slate-500 dark:text-slate-400 block mt-0.5">
                          {lang === 'hi' ? 'खर्च काटकर' : 'After Expense'}
                        </span>
                      </div>
                    </div>

                    {/* Direct Bills vs Udhar Recovery Split for that Day */}
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-2 px-1">
                      <span>
                        {lang === 'hi' ? 'सीधी बिल पेमेंट:' : 'Direct Bills:'}{' '}
                        <strong className="text-teal-700 dark:text-teal-300">
                          ₹{day.directReceived.toLocaleString('en-IN')}
                        </strong>
                      </span>
                      <span>
                        {lang === 'hi' ? 'उधार वसूली (Jama):' : 'Udhar Recovery:'}{' '}
                        <strong className="text-orange-600 dark:text-orange-400">
                          ₹{day.udharReceived.toLocaleString('en-IN')}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Expanded Day Details: List of Payments & Expenses on that Date */}
                  {isExpanded && (
                    <div className="p-2.5 space-y-2.5">
                      {/* That Day's Expenses (if any) */}
                      {day.dayExpenses.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-black text-rose-600 dark:text-rose-400 uppercase px-1 flex items-center gap-1">
                            <ReceiptText className="w-3 h-3" />
                            <span>
                              {lang === 'hi'
                                ? `इस दिन के खर्च (-₹${day.expenseTotal.toLocaleString('en-IN')})`
                                : `Day's Expenses Deducted (-₹${day.expenseTotal.toLocaleString('en-IN')})`}
                            </span>
                          </span>
                          {day.dayExpenses.map((exp) => (
                            <div
                              key={exp.id}
                              className="p-2 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/80 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-rose-950 dark:text-rose-200 truncate">
                                  {exp.title}
                                </div>
                                <div className="text-[10px] text-rose-700/80 dark:text-rose-300/80">
                                  {exp.paymentMethod.toUpperCase()}
                                  {exp.notes ? ` • ${exp.notes}` : ''}
                                </div>
                              </div>
                              <span className="font-black text-xs text-rose-600 dark:text-rose-400 shrink-0">
                                -₹{exp.amount.toLocaleString('en-IN')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* That Day's Received Payments */}
                      {day.payments.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-black text-teal-700 dark:text-teal-400 uppercase px-1 flex items-center gap-1">
                            <Wallet className="w-3 h-3" />
                            <span>
                              {lang === 'hi'
                                ? `इस दिन प्राप्त पेमेंट (+₹${day.grossReceived.toLocaleString('en-IN')})`
                                : `Payments Received (+₹${day.grossReceived.toLocaleString('en-IN')})`}
                            </span>
                          </span>
                          {day.payments.map((pay) => (
                            <div
                              key={pay.id}
                              onClick={() => {
                                if (onOpenCustomerLedger) {
                                  onClose();
                                  onOpenCustomerLedger(pay.customerName, pay.customerPhone);
                                }
                              }}
                              className={`p-2.5 rounded-xl cursor-pointer transition flex items-center justify-between gap-2 ${
                                pay.isUdharCollection
                                  ? 'bg-orange-50/60 dark:bg-orange-950/30 border-2 border-orange-400 dark:border-orange-500'
                                  : 'bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <div
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                    pay.isUdharCollection
                                      ? 'bg-orange-100 dark:bg-orange-900/70 text-orange-600 dark:text-orange-300'
                                      : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  <ArrowDownRight className="w-3.5 h-3.5" />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-black text-xs text-slate-900 dark:text-white truncate">
                                      {pay.customerName}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.2 rounded text-[9px] font-black uppercase ${
                                        pay.paymentMethod === 'cash'
                                          ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                          : 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300'
                                      }`}
                                    >
                                      {pay.paymentMethod}
                                    </span>
                                    {pay.isUdharCollection && (
                                      <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-orange-500 text-white">
                                        {lang === 'hi' ? 'उधार वसूली' : 'UDHAR JAMA'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                    {new Date(pay.timestamp).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}{' '}
                                    • {pay.billNumber}
                                  </div>
                                </div>
                              </div>

                              <span
                                className={`font-black text-xs shrink-0 ${
                                  pay.isUdharCollection
                                    ? 'text-orange-600 dark:text-orange-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                +₹{pay.amount.toLocaleString('en-IN')}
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
      </div>
    </div>
  );
};
