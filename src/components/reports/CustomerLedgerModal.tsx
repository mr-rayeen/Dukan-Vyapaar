import React, { useState, useMemo } from 'react';
import { Bill, PaymentRecord } from '../../types';
import { getLocalDateKey, formatDateGroupHeader } from '../../utils/dateUtils';
import {
  X,
  User,
  Phone,
  Calendar,
  Wallet,
  CheckCircle,
  ArrowDownRight,
  Plus,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface CustomerLedgerModalProps {
  isOpen: boolean;
  onClose: () => void;
  customerName: string;
  customerPhone?: string;
  bills: Bill[];
  onOpenPartPayment: (bill: Bill | null, custName: string, custPhone?: string) => void;
  onViewBill?: (bill: Bill) => void;
  lang: 'hi' | 'en';
}

export const CustomerLedgerModal: React.FC<CustomerLedgerModalProps> = ({
  isOpen,
  onClose,
  customerName,
  customerPhone,
  bills,
  onOpenPartPayment,
  onViewBill,
  lang,
}) => {
  const [activeLedgerTab, setActiveLedgerTab] = useState<'all' | 'pending' | 'payments'>('all');
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});

  // Reset collapsed state when switching tabs
  React.useEffect(() => {
    setCollapsedDates({});
  }, [activeLedgerTab, customerName]);

  // Filter all bills belonging to this customer and sort newest-first
  const customerBills = useMemo(() => {
    if (!customerName) return [];
    return bills
      .filter((b) => b.customerName.trim().toLowerCase() === customerName.trim().toLowerCase())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [bills, customerName]);

  // Compute lifetime customer statistics
  const totalBilled = customerBills.reduce((acc, b) => acc + b.totalAmount, 0);

  // Aggregate all payments received from this customer (stored in bill.payments or inferred from paid bills)
  const allPayments = useMemo(() => {
    const list: PaymentRecord[] = [];
    customerBills.forEach((b) => {
      if (b.payments && b.payments.length > 0) {
        list.push(...b.payments);
      } else if (b.paymentMethod !== 'udhar' || b.isUdharPaid) {
        list.push({
          id: `pay-auto-${b.id}`,
          billId: b.id,
          billNumber: b.billNumber,
          customerName: b.customerName,
          customerPhone: b.customerPhone,
          amount: b.totalAmount,
          paymentMethod: b.paymentMethod === 'udhar' ? 'cash' : (b.paymentMethod as any),
          notes: b.paymentMethod === 'udhar' ? 'Full Udhar Settlement' : 'Paid at Billing',
          date: b.createdAt,
          createdAt: b.createdAt,
        });
      }
    });
    list.sort(
      (a, b) =>
        new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime()
    );
    return list;
  }, [customerBills]);

  const pendingBills = useMemo(() => {
    return customerBills.filter((b) => {
      if (b.paymentMethod !== 'udhar') return false;
      const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
      return !b.isUdharPaid && paid < b.totalAmount;
    });
  }, [customerBills]);

  // Date-grouped All Bills
  const allBillDateGroups = useMemo(() => {
    const groups: { dateKey: string; totalAmount: number; items: Bill[] }[] = [];
    const map = new Map<string, { dateKey: string; totalAmount: number; items: Bill[] }>();
    customerBills.forEach((b) => {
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
  }, [customerBills]);

  // Date-grouped Pending Bills
  const pendingBillDateGroups = useMemo(() => {
    const groups: { dateKey: string; totalDue: number; items: Bill[] }[] = [];
    const map = new Map<string, { dateKey: string; totalDue: number; items: Bill[] }>();
    pendingBills.forEach((b) => {
      const dKey = getLocalDateKey(b.createdAt);
      let grp = map.get(dKey);
      if (!grp) {
        grp = { dateKey: dKey, totalDue: 0, items: [] };
        map.set(dKey, grp);
        groups.push(grp);
      }
      grp.items.push(b);
      const paid = b.paidAmount || 0;
      grp.totalDue += Math.max(0, b.totalAmount - paid);
    });
    return groups;
  }, [pendingBills]);

  // Date-grouped Payments
  const paymentDateGroups = useMemo(() => {
    const groups: { dateKey: string; totalAmount: number; items: PaymentRecord[] }[] = [];
    const map = new Map<string, { dateKey: string; totalAmount: number; items: PaymentRecord[] }>();
    allPayments.forEach((p) => {
      const dKey = getLocalDateKey(p.createdAt || p.date);
      let grp = map.get(dKey);
      if (!grp) {
        grp = { dateKey: dKey, totalAmount: 0, items: [] };
        map.set(dKey, grp);
        groups.push(grp);
      }
      grp.items.push(p);
      grp.totalAmount += p.amount;
    });
    return groups;
  }, [allPayments]);

  if (!isOpen || !customerName) return null;

  // Calculate total collected and pending udhar
  let totalCollected = 0;
  let totalPending = 0;

  customerBills.forEach((b) => {
    if (b.paymentMethod === 'udhar') {
      const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
      const remaining = Math.max(0, b.totalAmount - paid);
      totalCollected += paid;
      totalPending += remaining;
    } else {
      totalCollected += b.totalAmount;
    }
  });

  const activeDateKeys =
    activeLedgerTab === 'all'
      ? allBillDateGroups.map((g) => g.dateKey)
      : activeLedgerTab === 'pending'
      ? pendingBillDateGroups.map((g) => g.dateKey)
      : paymentDateGroups.map((g) => g.dateKey);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-100 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Banner */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 p-4 text-white shrink-0">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0 font-black text-sm">
                <User className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block">
                  {lang === 'hi' ? 'ग्राहक खाता / लेजर (Customer Ledger)' : 'Customer Khata & Ledger'}
                </span>
                <h3 className="font-black text-base leading-tight tracking-tight mt-0.5">
                  {customerName}
                </h3>
                {customerPhone && (
                  <span className="text-xs text-slate-300 font-medium flex items-center gap-1 mt-0.5">
                    <Phone className="w-3 h-3 text-emerald-400" />
                    {customerPhone}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Ledger Summary Cards */}
          <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-slate-800">
            <div className="bg-slate-800/80 rounded-xl p-2 text-center">
              <span className="text-[9px] font-bold text-slate-400 uppercase block">
                {lang === 'hi' ? 'कुल खरीदारी' : 'Total Bought'}
              </span>
              <div className="text-xs font-black text-white mt-0.5">
                ₹{totalBilled.toLocaleString('en-IN')}
              </div>
            </div>

            <div className="bg-emerald-950/60 border border-emerald-500/30 rounded-xl p-2 text-center">
              <span className="text-[9px] font-bold text-emerald-300 uppercase block">
                {lang === 'hi' ? 'कुल जमा (Paid)' : 'Total Paid'}
              </span>
              <div className="text-xs font-black text-emerald-400 mt-0.5">
                ₹{totalCollected.toLocaleString('en-IN')}
              </div>
            </div>

            <div
              className={`rounded-xl p-2 text-center border ${
                totalPending > 0
                  ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                  : 'bg-slate-800/80 border-slate-700 text-slate-300'
              }`}
            >
              <span className="text-[9px] font-bold uppercase block">
                {lang === 'hi' ? 'बाकी उधार' : 'Balance Due'}
              </span>
              <div className="text-xs font-black mt-0.5">
                ₹{totalPending.toLocaleString('en-IN')}
              </div>
            </div>
          </div>
        </div>

        {/* Action Button Bar */}
        <div className="p-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            {/* Filter Sub-Tabs */}
            <div className="flex gap-1 bg-slate-200/80 dark:bg-slate-900 p-0.5 rounded-lg text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setActiveLedgerTab('all')}
                className={`px-2 py-1 rounded-md transition ${
                  activeLedgerTab === 'all'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs font-black'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lang === 'hi' ? 'सभी बिल' : 'All Bills'} ({customerBills.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveLedgerTab('pending')}
                className={`px-2 py-1 rounded-md transition flex items-center gap-1 ${
                  activeLedgerTab === 'pending'
                    ? 'bg-rose-600 text-white shadow-2xs font-black'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <span>{lang === 'hi' ? 'बाकी बिल' : 'Pending'}</span>
                {pendingBills.length > 0 && (
                  <span className="px-1 text-[9px] bg-white text-rose-700 rounded-full font-black">
                    {pendingBills.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveLedgerTab('payments')}
                className={`px-2 py-1 rounded-md transition ${
                  activeLedgerTab === 'payments'
                    ? 'bg-emerald-600 text-white shadow-2xs font-black'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lang === 'hi' ? 'जमा रकम' : 'Payments'} ({allPayments.length})
              </button>
            </div>

            {/* Quick Custom Money Deposit button */}
            <button
              type="button"
              onClick={() => onOpenPartPayment(null, customerName, customerPhone)}
              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black rounded-lg shadow-xs flex items-center gap-1 active:scale-95 transition shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'रुपये जमा' : 'Add Payment'}</span>
            </button>
          </div>

          {activeDateKeys.length > 1 && (
            <div className="flex items-center justify-between px-0.5 text-[10px]">
              <span className="font-bold text-slate-500 dark:text-slate-400">
                {activeDateKeys.length} {lang === 'hi' ? 'तारीख समूह' : 'Date Groups'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={expandAllDates}
                  className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-extrabold text-slate-700 dark:text-slate-200 hover:border-emerald-400 transition"
                >
                  {lang === 'hi' ? 'सब खोलें (Expand All)' : 'Expand All'}
                </button>
                <button
                  type="button"
                  onClick={collapseAllDates}
                  className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
                >
                  {lang === 'hi' ? 'सब बंद (Collapse All)' : 'Collapse All'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Ledger Scrollable Content */}
        <div className="p-3 overflow-y-auto flex-1 space-y-3 text-xs">
          {/* 1. ALL BILLS VIEW (Date-grouped & Collapsible) */}
          {activeLedgerTab === 'all' && (
            <div className="space-y-3">
              {allBillDateGroups.map((group) => {
                const isCollapsed = Boolean(collapsedDates[group.dateKey]);
                return (
                  <div
                    key={group.dateKey}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-900/50 shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => toggleDateCollapse(group.dateKey)}
                      className="w-full px-3 py-2 bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-[11px] font-black truncate">
                          {formatDateGroupHeader(group.dateKey, lang)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-bold bg-white/15 px-2 py-0.2 rounded-full text-slate-200">
                          {group.items.length} {lang === 'hi' ? 'बिल' : 'Bills'}
                        </span>
                        <span className="text-[11px] font-black text-emerald-300">
                          ₹{group.totalAmount.toLocaleString('en-IN')}
                        </span>
                        {isCollapsed ? (
                          <ChevronDown className="w-4 h-4 text-slate-300" />
                        ) : (
                          <ChevronUp className="w-4 h-4 text-slate-300" />
                        )}
                      </div>
                    </button>

                    {!isCollapsed && (
                      <div className="p-2 space-y-2">
                        {group.items.map((bill) => {
                          const paid = bill.paidAmount || (bill.isUdharPaid ? bill.totalAmount : 0);
                          const remaining = Math.max(0, bill.totalAmount - paid);
                          const isFullyPaid = bill.isUdharPaid || remaining === 0;

                          return (
                            <div
                              key={bill.id}
                              onClick={() => onViewBill && onViewBill(bill)}
                              className="p-3 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-2xs hover:border-emerald-400 transition cursor-pointer space-y-1.5"
                            >
                              <div className="flex justify-between items-start">
                                <div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-black text-slate-900 dark:text-white text-xs">
                                      {bill.billNumber}
                                    </span>
                                    {bill.isEdited && (
                                      <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 uppercase">
                                        Edited
                                      </span>
                                    )}
                                    {(bill.isOldPadBill || bill.noStockDeduction) && (
                                      <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                                        PAD BILL
                                      </span>
                                    )}
                                    <span
                                      className={`text-[9px] font-black px-1.5 py-0.2 rounded uppercase ${
                                        isFullyPaid
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                      }`}
                                    >
                                      {isFullyPaid ? 'Paid' : `Due ₹${remaining}`}
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-slate-400 block mt-0.5 font-semibold">
                                    {new Date(bill.createdAt).toLocaleTimeString('en-IN', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>

                                <div className="text-right">
                                  <div className="text-xs font-black text-slate-900 dark:text-white">
                                    ₹{bill.totalAmount.toLocaleString('en-IN')}
                                  </div>
                                  {paid > 0 && !isFullyPaid && (
                                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold block">
                                      Recvd: ₹{paid}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Items brief */}
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 p-1.5 rounded-lg">
                                {bill.items.map((it, idx) => (
                                  <span key={idx} className="mr-2">
                                    {it.productName} (
                                    {it.cartonQty > 0 ? `${it.cartonQty} Box ` : ''}
                                    {it.pieceQty > 0 ? `${it.pieceQty} Ladi` : ''})
                                    {idx < bill.items.length - 1 ? ' • ' : ''}
                                  </span>
                                ))}
                              </div>

                              {/* Part Payment CTA if not fully paid */}
                              {!isFullyPaid && (
                                <div className="pt-1 flex items-center justify-between">
                                  <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                    Pending: ₹{remaining}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenPartPayment(bill, customerName, customerPhone);
                                    }}
                                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black rounded-lg shadow-2xs active:scale-95 transition"
                                  >
                                    + {lang === 'hi' ? 'किस्त / पार्ट पेमेंट लें' : 'Collect Payment'}
                                  </button>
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
          )}

          {/* 2. PENDING BILLS ONLY (Date-grouped & Collapsible) */}
          {activeLedgerTab === 'pending' && (
            <div className="space-y-3">
              {pendingBillDateGroups.length === 0 ? (
                <div className="p-6 text-center text-slate-400">
                  <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-80" />
                  <p className="font-bold text-xs">
                    {lang === 'hi'
                      ? 'कोई बाकी बिल नहीं है! खाता पूर्ण चुकता है।'
                      : 'All bills settled! Zero outstanding.'}
                  </p>
                </div>
              ) : (
                pendingBillDateGroups.map((group) => {
                  const isCollapsed = Boolean(collapsedDates[group.dateKey]);
                  return (
                    <div
                      key={group.dateKey}
                      className="rounded-xl border border-amber-200 dark:border-amber-900/60 overflow-hidden bg-amber-50/30 dark:bg-slate-900/50 shadow-2xs"
                    >
                      <button
                        type="button"
                        onClick={() => toggleDateCollapse(group.dateKey)}
                        className="w-full px-3 py-2 bg-gradient-to-r from-amber-800 via-orange-900 to-slate-900 text-white flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Calendar className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          <span className="text-[11px] font-black truncate">
                            {formatDateGroupHeader(group.dateKey, lang)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] font-bold bg-white/15 px-2 py-0.2 rounded-full text-amber-100">
                            {group.items.length} {lang === 'hi' ? 'बाकी बिल' : 'Due'}
                          </span>
                          <span className="text-[11px] font-black text-amber-300">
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
                                className="p-3 rounded-xl bg-white dark:bg-slate-800/90 border border-rose-200 dark:border-rose-900/60 shadow-2xs space-y-2"
                              >
                                <div className="flex justify-between items-start">
                                  <div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-black text-slate-900 dark:text-white text-xs">
                                        {bill.billNumber}
                                      </span>
                                      {bill.isEdited && (
                                        <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 uppercase">
                                          Edited
                                        </span>
                                      )}
                                      {(bill.isOldPadBill || bill.noStockDeduction) && (
                                        <span className="text-[9px] font-black px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                                          PAD BILL
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[10px] text-slate-400 font-semibold">
                                      {new Date(bill.createdAt).toLocaleTimeString('en-IN', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                  </div>
                                  <div className="text-right">
                                    <span className="text-[10px] text-slate-400 block">
                                      Total: ₹{bill.totalAmount}
                                    </span>
                                    <span className="text-sm font-black text-rose-600 dark:text-rose-400">
                                      Due: ₹{remaining}
                                    </span>
                                  </div>
                                </div>

                                {paid > 0 && (
                                  <div className="flex justify-between text-[10px] bg-slate-50 dark:bg-slate-900 p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 font-bold">
                                    <span>Part Payment Received:</span>
                                    <span>₹{paid}</span>
                                  </div>
                                )}

                                <button
                                  type="button"
                                  onClick={() => onOpenPartPayment(bill, customerName, customerPhone)}
                                  className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-lg shadow-2xs active:scale-95 transition flex items-center justify-center gap-1.5"
                                >
                                  <Wallet className="w-3.5 h-3.5" />
                                  <span>
                                    {lang === 'hi'
                                      ? 'जमा लें (Collect Due ₹' + remaining + ')'
                                      : 'Receive Part / Full Due (₹' + remaining + ')'}
                                  </span>
                                </button>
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
          )}

          {/* 3. PARTED PAYMENTS RECEIVED LOG (Date-grouped & Collapsible) */}
          {activeLedgerTab === 'payments' && (
            <div className="space-y-3">
              {paymentDateGroups.length === 0 ? (
                <div className="p-6 text-center text-slate-400">
                  <Wallet className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="font-bold text-xs">
                    {lang === 'hi' ? 'कोई जमा एंट्री नहीं है' : 'No recorded payments.'}
                  </p>
                </div>
              ) : (
                paymentDateGroups.map((group) => {
                  const isCollapsed = Boolean(collapsedDates[group.dateKey]);
                  return (
                    <div
                      key={group.dateKey}
                      className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 overflow-hidden bg-white dark:bg-slate-900 shadow-2xs"
                    >
                      <button
                        type="button"
                        onClick={() => toggleDateCollapse(group.dateKey)}
                        className="w-full px-3 py-2 bg-gradient-to-r from-emerald-900 to-slate-900 text-white flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Calendar className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span className="text-[11px] font-black truncate">
                            {formatDateGroupHeader(group.dateKey, lang)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] font-bold bg-white/15 px-2 py-0.2 rounded-full text-emerald-100">
                            {group.items.length} {lang === 'hi' ? 'पेमेंट' : 'Pay'}
                          </span>
                          <span className="text-[11px] font-black text-emerald-300">
                            +₹{group.totalAmount.toLocaleString('en-IN')}
                          </span>
                          {isCollapsed ? (
                            <ChevronDown className="w-4 h-4 text-emerald-200" />
                          ) : (
                            <ChevronUp className="w-4 h-4 text-emerald-200" />
                          )}
                        </div>
                      </button>

                      {!isCollapsed && (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {group.items.map((p, idx) => (
                            <div
                              key={p.id || idx}
                              className="p-2.5 flex items-start justify-between gap-2 bg-slate-50/60 dark:bg-slate-800/60"
                            >
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                                  <ArrowDownRight className="w-3.5 h-3.5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                                      {p.billNumber
                                        ? `Against ${p.billNumber}`
                                        : 'Account Credit / Part Payment'}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mt-0.5">
                                    <span className="font-bold">
                                      {new Date(p.createdAt || p.date).toLocaleTimeString('en-IN', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                    <span>•</span>
                                    <span className="uppercase font-extrabold text-[9px] px-1 rounded bg-slate-200 dark:bg-slate-700">
                                      {p.paymentMethod}
                                    </span>
                                  </div>
                                  {p.notes && (
                                    <div className="mt-1 px-2 py-1 rounded-md bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                                      📝 {lang === 'hi' ? 'रिमार्क:' : 'Remark:'} {p.notes}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                                  +₹{p.amount.toLocaleString('en-IN')}
                                </span>
                              </div>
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
        </div>
      </div>
    </div>
  );
};
