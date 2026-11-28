import React, { useState, useMemo } from 'react';
import { Bill } from '../../types';
import {
  X,
  Calendar,
  CreditCard,
  Wallet,
  ArrowDownRight,
  FileText,
  User,
  Phone,
  Plus,
  ExternalLink,
  CheckCircle,
  Search,
} from 'lucide-react';

export type BreakdownMode = 'cash' | 'upi' | 'udhar' | 'jama';

interface PaymentModeDetailModalProps {
  isOpen: boolean;
  mode: BreakdownMode | null;
  onClose: () => void;
  bills: Bill[];
  lang: 'hi' | 'en';
  onViewBill?: (bill: Bill) => void;
  onOpenCustomerLedger?: (name: string, phone?: string) => void;
  onOpenPartPayment?: (bill: Bill | null, customerName: string, customerPhone?: string) => void;
  onSwitchReportTab?: (tab: 'udhar' | 'collections') => void;
}

interface UnifiedTransactionItem {
  id: string;
  kind: 'direct_bill' | 'udhar_recovery';
  bill: Bill;
  billNumber: string;
  customerName: string;
  customerPhone?: string;
  amount: number;
  paymentMethod: 'cash' | 'upi';
  timestamp: string;
  notes?: string;
  isPadBill: boolean;
  itemsCount: number;
}

export const PaymentModeDetailModal: React.FC<PaymentModeDetailModalProps> = ({
  isOpen,
  mode,
  onClose,
  bills,
  lang,
  onViewBill,
  onOpenCustomerLedger,
  onOpenPartPayment,
  onSwitchReportTab,
}) => {
  const [subFilter, setSubFilter] = useState<'all' | 'primary' | 'secondary'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Reset subFilter & search when mode changes
  React.useEffect(() => {
    setSubFilter('all');
    setSearchQuery('');
  }, [mode]);

  const data = useMemo(() => {
    const directCashBills: Bill[] = [];
    const directUpiBills: Bill[] = [];
    const pendingUdharBills: Bill[] = [];
    const appPendingUdharBills: Bill[] = [];
    const padPendingUdharBills: Bill[] = [];

    const cashRecoveries: UnifiedTransactionItem[] = [];
    const upiRecoveries: UnifiedTransactionItem[] = [];
    const allJamaRecoveries: UnifiedTransactionItem[] = [];

    bills.forEach((b) => {
      const isPad = Boolean(b.isOldPadBill || b.noStockDeduction);

      if (b.paymentMethod === 'cash') {
        directCashBills.push(b);
      } else if (b.paymentMethod === 'upi') {
        directUpiBills.push(b);
      } else if (b.paymentMethod === 'udhar') {
        const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
        const due = Math.max(0, b.totalAmount - paid);
        if (!b.isUdharPaid && due > 0) {
          pendingUdharBills.push(b);
          if (isPad) {
            padPendingUdharBills.push(b);
          } else {
            appPendingUdharBills.push(b);
          }
        }
      }

      // Collect part payments / udhar recoveries attached to this bill
      if (b.payments && b.payments.length > 0) {
        b.payments.forEach((p, idx) => {
          const item: UnifiedTransactionItem = {
            id: p.id || `rec-${b.id}-${idx}`,
            kind: 'udhar_recovery',
            bill: b,
            billNumber: p.billNumber || b.billNumber,
            customerName: p.customerName || b.customerName,
            customerPhone: p.customerPhone || b.customerPhone,
            amount: p.amount,
            paymentMethod: p.paymentMethod === 'upi' ? 'upi' : 'cash',
            timestamp: p.createdAt || p.date || b.updatedAt || b.createdAt,
            notes: p.notes,
            isPadBill: isPad,
            itemsCount: b.items.length,
          };

          if (item.paymentMethod === 'cash') {
            cashRecoveries.push(item);
          } else {
            upiRecoveries.push(item);
          }
          allJamaRecoveries.push(item);
        });
      } else if (b.paymentMethod === 'udhar' && b.isUdharPaid) {
        // Fallback if an Udhar bill was marked settled without granular payments array
        const settledItem: UnifiedTransactionItem = {
          id: `settled-${b.id}`,
          kind: 'udhar_recovery',
          bill: b,
          billNumber: b.billNumber,
          customerName: b.customerName,
          customerPhone: b.customerPhone,
          amount: b.totalAmount,
          paymentMethod: 'cash',
          timestamp: b.updatedAt || b.createdAt,
          notes: lang === 'hi' ? 'पूर्ण उधार चुकता' : 'Full Udhar Settlement',
          isPadBill: isPad,
          itemsCount: b.items.length,
        };
        cashRecoveries.push(settledItem);
        allJamaRecoveries.push(settledItem);
      }
    });

    const directCashTotal = directCashBills.reduce((s, b) => s + b.totalAmount, 0);
    const cashRecoveryTotal = cashRecoveries.reduce((s, r) => s + r.amount, 0);

    const directUpiTotal = directUpiBills.reduce((s, b) => s + b.totalAmount, 0);
    const upiRecoveryTotal = upiRecoveries.reduce((s, r) => s + r.amount, 0);

    const calcDue = (list: Bill[]) =>
      list.reduce((s, b) => s + Math.max(0, b.totalAmount - (b.paidAmount || 0)), 0);

    const totalUdharDue = calcDue(pendingUdharBills);
    const appUdharDue = calcDue(appPendingUdharBills);
    const padUdharDue = calcDue(padPendingUdharBills);

    const jamaTotal = allJamaRecoveries.reduce((s, r) => s + r.amount, 0);

    return {
      directCashBills,
      directUpiBills,
      pendingUdharBills,
      appPendingUdharBills,
      padPendingUdharBills,
      cashRecoveries,
      upiRecoveries,
      allJamaRecoveries,
      directCashTotal,
      cashRecoveryTotal,
      totalCash: directCashTotal + cashRecoveryTotal,
      directUpiTotal,
      upiRecoveryTotal,
      totalUpi: directUpiTotal + upiRecoveryTotal,
      totalUdharDue,
      appUdharDue,
      padUdharDue,
      jamaTotal,
    };
  }, [bills, lang]);

  if (!isOpen || !mode) return null;

  const formatDateTime = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const dateStr = d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const timeStr = d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${dateStr} • ${timeStr}`;
  };

  // Header & Theme Config per mode
  const headerConfig = {
    cash: {
      gradient: 'from-emerald-700 via-emerald-800 to-slate-900',
      badgeBg: 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300',
      label: lang === 'hi' ? 'CASH (नकद) हिसाब विवरण' : 'CASH Breakdown & Details',
      total: data.totalCash,
      box1Label: lang === 'hi' ? 'सीधे नकद बिल (Direct)' : 'Direct Cash Bills',
      box1Amount: data.directCashTotal,
      box1Count: `${data.directCashBills.length} ${lang === 'hi' ? 'बिल' : 'Bills'}`,
      box2Label: lang === 'hi' ? 'उधार नकद वसूली (Jama)' : 'Udhar Cash Jama',
      box2Amount: data.cashRecoveryTotal,
      box2Count: `${data.cashRecoveries.length} ${lang === 'hi' ? 'वसूली' : 'Entries'}`,
      tabAll: lang === 'hi' ? 'सभी नकद (All)' : 'All Cash',
      tabPrimary: lang === 'hi' ? `सीधे बिल (${data.directCashBills.length})` : `Direct Bills (${data.directCashBills.length})`,
      tabSecondary: lang === 'hi' ? `उधार वसूली (${data.cashRecoveries.length})` : `Udhar Jama (${data.cashRecoveries.length})`,
    },
    upi: {
      gradient: 'from-blue-700 via-indigo-800 to-slate-900',
      badgeBg: 'bg-blue-500/20 border-blue-400/30 text-blue-300',
      label: lang === 'hi' ? 'UPI (ऑनलाइन) हिसाब विवरण' : 'UPI Breakdown & Details',
      total: data.totalUpi,
      box1Label: lang === 'hi' ? 'सीधे UPI बिल (Direct)' : 'Direct UPI Bills',
      box1Amount: data.directUpiTotal,
      box1Count: `${data.directUpiBills.length} ${lang === 'hi' ? 'बिल' : 'Bills'}`,
      box2Label: lang === 'hi' ? 'उधार UPI वसूली (Jama)' : 'Udhar UPI Jama',
      box2Amount: data.upiRecoveryTotal,
      box2Count: `${data.upiRecoveries.length} ${lang === 'hi' ? 'वसूली' : 'Entries'}`,
      tabAll: lang === 'hi' ? 'सभी UPI (All)' : 'All UPI',
      tabPrimary: lang === 'hi' ? `सीधे बिल (${data.directUpiBills.length})` : `Direct Bills (${data.directUpiBills.length})`,
      tabSecondary: lang === 'hi' ? `उधार वसूली (${data.upiRecoveries.length})` : `Udhar Jama (${data.upiRecoveries.length})`,
    },
    udhar: {
      gradient: 'from-amber-600 via-orange-700 to-slate-900',
      badgeBg: 'bg-amber-500/20 border-amber-300/30 text-amber-200',
      label: lang === 'hi' ? 'UDHAR (कुल बाकी) विवरण' : 'Pending Udhar Breakdown',
      total: data.totalUdharDue,
      box1Label: lang === 'hi' ? 'ऐप उधार बिल (App)' : 'App Udhar Due',
      box1Amount: data.appUdharDue,
      box1Count: `${data.appPendingUdharBills.length} ${lang === 'hi' ? 'बिल बाकी' : 'Bills Due'}`,
      box2Label: lang === 'hi' ? 'पैड उधार बिल (Old Pad)' : 'Old Pad Bills Due',
      box2Amount: data.padUdharDue,
      box2Count: `${data.padPendingUdharBills.length} ${lang === 'hi' ? 'पैड बिल' : 'Pad Bills'}`,
      tabAll: lang === 'hi' ? `सभी बाकी (${data.pendingUdharBills.length})` : `All Due (${data.pendingUdharBills.length})`,
      tabPrimary: lang === 'hi' ? `ऐप बिल (${data.appPendingUdharBills.length})` : `App Bills (${data.appPendingUdharBills.length})`,
      tabSecondary: lang === 'hi' ? `पैड बिल (${data.padPendingUdharBills.length})` : `Pad Bills (${data.padPendingUdharBills.length})`,
    },
    jama: {
      gradient: 'from-teal-700 via-emerald-800 to-slate-900',
      badgeBg: 'bg-teal-500/20 border-teal-400/30 text-teal-200',
      label: lang === 'hi' ? 'JAMA (उधार वसूली) विवरण' : 'Udhar Recovered (Jama) Details',
      total: data.jamaTotal,
      box1Label: lang === 'hi' ? 'नकद वसूली (Cash Jama)' : 'Cash Recovery',
      box1Amount: data.cashRecoveryTotal,
      box1Count: `${data.cashRecoveries.length} ${lang === 'hi' ? 'पेमेंट' : 'Payments'}`,
      box2Label: lang === 'hi' ? 'UPI वसूली (UPI Jama)' : 'UPI Recovery',
      box2Amount: data.upiRecoveryTotal,
      box2Count: `${data.upiRecoveries.length} ${lang === 'hi' ? 'पेमेंट' : 'Payments'}`,
      tabAll: lang === 'hi' ? `सभी वसूली (${data.allJamaRecoveries.length})` : `All Jama (${data.allJamaRecoveries.length})`,
      tabPrimary: lang === 'hi' ? `नकद (${data.cashRecoveries.length})` : `Cash (${data.cashRecoveries.length})`,
      tabSecondary: lang === 'hi' ? `UPI (${data.upiRecoveries.length})` : `UPI (${data.upiRecoveries.length})`,
    },
  }[mode];

  // Build filtered list for Cash / UPI / Jama
  const getTransactionList = (): UnifiedTransactionItem[] => {
    let list: UnifiedTransactionItem[] = [];

    if (mode === 'cash') {
      const directItems: UnifiedTransactionItem[] = data.directCashBills.map((b) => ({
        id: `bill-${b.id}`,
        kind: 'direct_bill',
        bill: b,
        billNumber: b.billNumber,
        customerName: b.customerName,
        customerPhone: b.customerPhone,
        amount: b.totalAmount,
        paymentMethod: 'cash',
        timestamp: b.createdAt,
        isPadBill: Boolean(b.isOldPadBill || b.noStockDeduction),
        itemsCount: b.items.length,
      }));
      if (subFilter === 'primary') list = directItems;
      else if (subFilter === 'secondary') list = data.cashRecoveries;
      else list = [...directItems, ...data.cashRecoveries];
    } else if (mode === 'upi') {
      const directItems: UnifiedTransactionItem[] = data.directUpiBills.map((b) => ({
        id: `bill-${b.id}`,
        kind: 'direct_bill',
        bill: b,
        billNumber: b.billNumber,
        customerName: b.customerName,
        customerPhone: b.customerPhone,
        amount: b.totalAmount,
        paymentMethod: 'upi',
        timestamp: b.createdAt,
        isPadBill: Boolean(b.isOldPadBill || b.noStockDeduction),
        itemsCount: b.items.length,
      }));
      if (subFilter === 'primary') list = directItems;
      else if (subFilter === 'secondary') list = data.upiRecoveries;
      else list = [...directItems, ...data.upiRecoveries];
    } else if (mode === 'jama') {
      if (subFilter === 'primary') list = data.cashRecoveries;
      else if (subFilter === 'secondary') list = data.upiRecoveries;
      else list = data.allJamaRecoveries;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (item) =>
          item.customerName.toLowerCase().includes(q) ||
          (item.customerPhone && item.customerPhone.includes(q)) ||
          item.billNumber.toLowerCase().includes(q) ||
          (item.notes && item.notes.toLowerCase().includes(q))
      );
    }

    return list.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  };

  // Build filtered list for Pending Udhar
  const getPendingUdharList = (): Bill[] => {
    let list: Bill[] = [];
    if (subFilter === 'primary') list = data.appPendingUdharBills;
    else if (subFilter === 'secondary') list = data.padPendingUdharBills;
    else list = data.pendingUdharBills;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (b) =>
          b.customerName.toLowerCase().includes(q) ||
          (b.customerPhone && b.customerPhone.includes(q)) ||
          b.billNumber.toLowerCase().includes(q) ||
          (b.padNotes && b.padNotes.toLowerCase().includes(q))
      );
    }

    return [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  };

  const transactionList = mode !== 'udhar' ? getTransactionList() : [];
  const udharBillList = mode === 'udhar' ? getPendingUdharList() : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Colored Summary Banner */}
        <div className={`bg-gradient-to-r ${headerConfig.gradient} p-4 text-white shrink-0`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/80 block">
                {headerConfig.label}
              </span>
              <h3 className="text-2xl font-black tracking-tight mt-0.5">
                ₹{headerConfig.total.toLocaleString('en-IN')}
              </h3>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 2 Interactive Breakdown Boxes inside Banner */}
          <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-white/15">
            <button
              type="button"
              onClick={() => setSubFilter(subFilter === 'primary' ? 'all' : 'primary')}
              className={`p-2.5 rounded-xl text-left transition border ${
                subFilter === 'primary'
                  ? 'bg-white text-slate-900 border-white shadow-sm'
                  : 'bg-black/25 hover:bg-black/35 text-white border-white/10'
              }`}
            >
              <span
                className={`text-[10px] font-bold block ${
                  subFilter === 'primary' ? 'text-slate-600' : 'text-white/75'
                }`}
              >
                {headerConfig.box1Label}
              </span>
              <div className="text-sm font-black mt-0.5">
                ₹{headerConfig.box1Amount.toLocaleString('en-IN')}
              </div>
              <span
                className={`text-[10px] font-semibold block mt-0.5 ${
                  subFilter === 'primary' ? 'text-emerald-700' : 'text-white/70'
                }`}
              >
                {headerConfig.box1Count}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSubFilter(subFilter === 'secondary' ? 'all' : 'secondary')}
              className={`p-2.5 rounded-xl text-left transition border ${
                subFilter === 'secondary'
                  ? 'bg-white text-slate-900 border-white shadow-sm'
                  : 'bg-black/25 hover:bg-black/35 text-white border-white/10'
              }`}
            >
              <span
                className={`text-[10px] font-bold block ${
                  subFilter === 'secondary' ? 'text-slate-600' : 'text-white/75'
                }`}
              >
                {headerConfig.box2Label}
              </span>
              <div className="text-sm font-black mt-0.5">
                ₹{headerConfig.box2Amount.toLocaleString('en-IN')}
              </div>
              <span
                className={`text-[10px] font-semibold block mt-0.5 ${
                  subFilter === 'secondary' ? 'text-emerald-700' : 'text-white/70'
                }`}
              >
                {headerConfig.box2Count}
              </span>
            </button>
          </div>
        </div>

        {/* Sub-Filter Tabs & Search Bar */}
        <div className="p-2.5 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
          <div className="grid grid-cols-3 gap-1 bg-slate-200/80 dark:bg-slate-900 p-1 rounded-xl text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setSubFilter('all')}
              className={`py-1.5 px-2 rounded-lg transition truncate ${
                subFilter === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-black shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {headerConfig.tabAll}
            </button>
            <button
              type="button"
              onClick={() => setSubFilter('primary')}
              className={`py-1.5 px-2 rounded-lg transition truncate ${
                subFilter === 'primary'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-black shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {headerConfig.tabPrimary}
            </button>
            <button
              type="button"
              onClick={() => setSubFilter('secondary')}
              className={`py-1.5 px-2 rounded-lg transition truncate ${
                subFilter === 'secondary'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-black shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {headerConfig.tabSecondary}
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'ग्राहक नाम या बिल नं (#INV...) से खोजें...'
                  : 'Search customer name or bill #...'
              }
              className="w-full pl-8 pr-8 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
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
        </div>

        {/* Scrollable Transactions / Bills List */}
        <div className="p-3 overflow-y-auto flex-1 space-y-2 text-xs">
          {mode === 'udhar' ? (
            udharBillList.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-75" />
                <p className="font-bold text-xs">
                  {lang === 'hi' ? 'कोई बाकी उधार बिल नहीं है!' : 'No pending Udhar bills found!'}
                </p>
              </div>
            ) : (
              udharBillList.map((bill) => {
                const paid = bill.paidAmount || 0;
                const due = Math.max(0, bill.totalAmount - paid);
                const isPad = Boolean(bill.isOldPadBill || bill.noStockDeduction);

                return (
                  <div
                    key={bill.id}
                    className="p-3 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 shadow-2xs space-y-2 hover:border-amber-400 transition"
                  >
                    <div
                      className="flex items-start justify-between gap-2 cursor-pointer"
                      onClick={() => {
                        if (onViewBill) {
                          onClose();
                          onViewBill(bill);
                        }
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onOpenCustomerLedger) {
                                onClose();
                                onOpenCustomerLedger(bill.customerName, bill.customerPhone);
                              }
                            }}
                            className="font-black text-slate-900 dark:text-white hover:text-teal-600 dark:hover:text-teal-400 hover:underline text-xs truncate text-left cursor-pointer"
                          >
                            {bill.customerName}
                          </button>
                          {isPad ? (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                              {lang === 'hi' ? 'पैड बिल (No Stock Cut)' : 'PAD BILL'}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300">
                              {lang === 'hi' ? 'ऐप बिल' : 'APP BILL'}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                            {bill.billNumber}
                          </span>
                          <span>•</span>
                          <span>{formatDateTime(bill.createdAt)}</span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-sm font-black text-rose-600 dark:text-rose-400">
                          ₹{due.toLocaleString('en-IN')}{' '}
                          <span className="text-[10px] font-bold">
                            {lang === 'hi' ? 'बाकी' : 'Due'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                          {lang === 'hi'
                            ? `कुल ₹${bill.totalAmount.toLocaleString('en-IN')}${paid > 0 ? ` (₹${paid} जमा)` : ''}`
                            : `Total ₹${bill.totalAmount.toLocaleString('en-IN')}${paid > 0 ? ` (₹${paid} paid)` : ''}`}
                        </div>
                      </div>
                    </div>

                    {/* Quick Action Strip */}
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/60">
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenCustomerLedger) {
                            onClose();
                            onOpenCustomerLedger(bill.customerName, bill.customerPhone);
                          }
                        }}
                        className="text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-emerald-600 flex items-center gap-1"
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>{lang === 'hi' ? 'ग्राहक खाता' : 'Ledger'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        {onViewBill && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onViewBill(bill);
                            }}
                            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold hover:bg-slate-200 transition"
                          >
                            {lang === 'hi' ? 'बिल देखें' : 'View Bill'}
                          </button>
                        )}
                        {onOpenPartPayment && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenPartPayment(bill, bill.customerName, bill.customerPhone);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black shadow-2xs active:scale-95 transition flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{lang === 'hi' ? 'जमा लें' : 'Collect Pay'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )
          ) : transactionList.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              <Wallet className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="font-bold text-xs">
                {lang === 'hi' ? 'कोई एंट्री नहीं मिली।' : 'No matching transactions found.'}
              </p>
            </div>
          ) : (
            transactionList.map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  if (item.kind === 'direct_bill' && onViewBill) {
                    onClose();
                    onViewBill(item.bill);
                  } else if (onOpenCustomerLedger) {
                    onClose();
                    onOpenCustomerLedger(item.customerName, item.customerPhone);
                  } else if (onViewBill) {
                    onClose();
                    onViewBill(item.bill);
                  }
                }}
                className="p-3 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 shadow-2xs hover:border-emerald-400 cursor-pointer transition flex items-start justify-between gap-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      item.kind === 'direct_bill'
                        ? item.paymentMethod === 'upi'
                          ? 'bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400'
                          : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
                        : 'bg-teal-50 dark:bg-teal-950 text-teal-600 dark:text-teal-400'
                    }`}
                  >
                    {item.kind === 'direct_bill' ? (
                      <FileText className="w-4 h-4" />
                    ) : (
                      <ArrowDownRight className="w-4 h-4" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onOpenCustomerLedger) {
                            onClose();
                            onOpenCustomerLedger(item.customerName, item.customerPhone);
                          }
                        }}
                        className="font-black text-slate-900 dark:text-white hover:text-teal-600 dark:hover:text-teal-400 hover:underline text-xs truncate text-left cursor-pointer"
                      >
                        {item.customerName || 'Cash Customer'}
                      </button>

                      <span
                        className={`px-1.5 py-0.2 rounded text-[9px] font-black uppercase ${
                          item.kind === 'direct_bill'
                            ? item.paymentMethod === 'upi'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                        }`}
                      >
                        {item.kind === 'direct_bill'
                          ? lang === 'hi'
                            ? `सीधा ${item.paymentMethod.toUpperCase()} बिल`
                            : `Direct ${item.paymentMethod.toUpperCase()} Bill`
                          : lang === 'hi'
                          ? `उधार वसूली (${item.paymentMethod.toUpperCase()})`
                          : `Udhar Jama (${item.paymentMethod.toUpperCase()})`}
                      </span>

                      {item.isPadBill && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                          PAD BILL
                        </span>
                      )}
                    </div>

                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                        {item.billNumber}
                      </span>
                      <span>•</span>
                      <span>{formatDateTime(item.timestamp)}</span>
                    </div>

                    {item.notes && (
                      <div className="mt-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700/70 text-[10px] font-semibold text-slate-700 dark:text-slate-300 truncate">
                        💬 {item.notes}
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div
                    className={`text-sm font-black ${
                      item.paymentMethod === 'upi'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    +₹{item.amount.toLocaleString('en-IN')}
                  </div>
                  <span className="text-[9px] font-semibold text-slate-400 block">
                    {item.kind === 'direct_bill'
                      ? lang === 'hi'
                        ? 'बिल खोलें →'
                        : 'View Bill →'
                      : lang === 'hi'
                      ? 'खाता देखें →'
                      : 'View Ledger →'}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Bottom Footer Action Bar */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/90 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          {mode === 'udhar' && onSwitchReportTab ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSwitchReportTab('udhar');
              }}
              className="flex-1 py-2 px-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl shadow-xs active:scale-95 transition flex items-center justify-center gap-1.5"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>
                {lang === 'hi' ? 'पूरा उधार खाता टैब खोलें' : 'Open Full Udhar Khata Tab'}
              </span>
            </button>
          ) : mode === 'jama' && onSwitchReportTab ? (
            <div className="flex items-center gap-2 w-full">
              {onOpenPartPayment && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPartPayment(null, '', '');
                  }}
                  className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-xs active:scale-95 transition flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'पेमेंट जमा करें' : 'Collect Pay'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchReportTab('collections');
                }}
                className="flex-1 py-2 px-3 bg-teal-700 hover:bg-teal-800 text-white font-black text-xs rounded-xl shadow-xs active:scale-95 transition flex items-center justify-center gap-1.5"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'कलेक्शन टैब खोलें' : 'Collections Tab'}</span>
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={onClose}
            className={`py-2 px-4 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 font-extrabold text-xs rounded-xl transition ${
              mode === 'cash' || mode === 'upi' ? 'w-full' : ''
            }`}
          >
            {lang === 'hi' ? 'बंद करें (Close)' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
