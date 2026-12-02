import React, { useState, useMemo } from 'react';
import { Bill, PaymentTransferRecord } from '../../types';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import { getLocalDateKey, formatDateGroupHeader } from '../../utils/dateUtils';
import { getNetContraCashDelta } from '../../utils/storage';
import {
  X,
  Calendar,
  CreditCard,
  Wallet,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRight,
  FileText,
  User,
  Plus,
  CheckCircle,
  Search,
  ChevronDown,
  ChevronUp,
  History,
  RotateCcw,
} from 'lucide-react';

export type BreakdownMode = 'cash' | 'upi' | 'udhar' | 'jama';

interface PaymentModeDetailModalProps {
  isOpen: boolean;
  mode: BreakdownMode | null;
  onClose: () => void;
  bills: Bill[];
  paymentTransfers?: PaymentTransferRecord[];
  onSwitchPaymentMode?: (params: {
    billId: string;
    paymentId?: string;
    fromMode: 'cash' | 'upi';
    toMode: 'cash' | 'upi';
    amount: number;
    isUdharRecovery: boolean;
  }) => void;
  onCreateBalanceTransfer?: (params: {
    fromMode: 'cash' | 'upi';
    toMode: 'cash' | 'upi';
    amount: number;
    notes?: string;
  }) => void;
  onUndoPaymentTransfer?: (transferId: string) => void;
  lang: 'hi' | 'en';
  onViewBill?: (bill: Bill) => void;
  onOpenCustomerLedger?: (name: string, phone?: string) => void;
  onOpenPartPayment?: (bill: Bill | null, customerName: string, customerPhone?: string) => void;
  onSwitchReportTab?: (tab: 'udhar' | 'collections') => void;
}

interface UnifiedTransactionItem {
  id: string;
  kind: 'direct_bill' | 'udhar_recovery' | 'contra_transfer';
  bill?: Bill;
  paymentId?: string;
  transferId?: string;
  billNumber: string;
  customerName: string;
  customerPhone?: string;
  amount: number;
  isOutflow?: boolean;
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
  paymentTransfers = [],
  onSwitchPaymentMode,
  onCreateBalanceTransfer,
  onUndoPaymentTransfer,
  lang,
  onViewBill,
  onOpenCustomerLedger,
  onOpenPartPayment,
  onSwitchReportTab,
}) => {
  const [subFilter, setSubFilter] = useState<'all' | 'primary' | 'secondary'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});
  const [isTransferFormOpen, setIsTransferFormOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [transferAmountInput, setTransferAmountInput] = useState('');
  const [transferNoteInput, setTransferNoteInput] = useState('');

  // Reset subFilter, search & collapsed state when mode changes
  React.useEffect(() => {
    setSubFilter('all');
    setSearchQuery('');
    setCollapsedDates({});
    setIsTransferFormOpen(false);
    setIsHistoryOpen(false);
    setTransferAmountInput('');
    setTransferNoteInput('');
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
            paymentId: p.id,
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
          paymentId: undefined,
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

    const netContraCashDelta = getNetContraCashDelta(paymentTransfers);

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
      netContraCashDelta,
      totalCash: directCashTotal + cashRecoveryTotal + netContraCashDelta,
      directUpiTotal,
      upiRecoveryTotal,
      totalUpi: directUpiTotal + upiRecoveryTotal - netContraCashDelta,
      totalUdharDue,
      appUdharDue,
      padUdharDue,
      jamaTotal,
    };
  }, [bills, paymentTransfers, lang]);

  if (!isOpen || !mode) return null;

  const formatTimeOnly = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatDateTimeShort = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return `${d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })} • ${formatTimeOnly(iso)}`;
  };

  // Header & Theme Config per mode
  const headerConfig = {
    cash: {
      gradient: 'from-emerald-700 via-emerald-800 to-slate-900',
      dateHeaderBg: 'from-emerald-900 via-emerald-800 to-slate-900',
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
      tabPrimary:
        lang === 'hi'
          ? `सीधे बिल (${data.directCashBills.length})`
          : `Direct Bills (${data.directCashBills.length})`,
      tabSecondary:
        lang === 'hi'
          ? `उधार वसूली (${data.cashRecoveries.length})`
          : `Udhar Jama (${data.cashRecoveries.length})`,
    },
    upi: {
      gradient: 'from-blue-700 via-indigo-800 to-slate-900',
      dateHeaderBg: 'from-blue-900 via-indigo-900 to-slate-900',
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
      tabPrimary:
        lang === 'hi'
          ? `सीधे बिल (${data.directUpiBills.length})`
          : `Direct Bills (${data.directUpiBills.length})`,
      tabSecondary:
        lang === 'hi'
          ? `उधार वसूली (${data.upiRecoveries.length})`
          : `Udhar Jama (${data.upiRecoveries.length})`,
    },
    udhar: {
      gradient: 'from-amber-600 via-orange-700 to-slate-900',
      dateHeaderBg: 'from-amber-800 via-orange-900 to-slate-900',
      badgeBg: 'bg-amber-500/20 border-amber-300/30 text-amber-200',
      label: lang === 'hi' ? 'UDHAR (कुल बाकी) विवरण' : 'Pending Udhar Breakdown',
      total: data.totalUdharDue,
      box1Label: lang === 'hi' ? 'ऐप उधार बिल (App)' : 'App Udhar Due',
      box1Amount: data.appUdharDue,
      box1Count: `${data.appPendingUdharBills.length} ${lang === 'hi' ? 'बिल बाकी' : 'Bills Due'}`,
      box2Label: lang === 'hi' ? 'पैड उधार बिल (Old Pad)' : 'Old Pad Bills Due',
      box2Amount: data.padUdharDue,
      box2Count: `${data.padPendingUdharBills.length} ${lang === 'hi' ? 'पैड बिल' : 'Pad Bills'}`,
      tabAll:
        lang === 'hi'
          ? `सभी बाकी (${data.pendingUdharBills.length})`
          : `All Due (${data.pendingUdharBills.length})`,
      tabPrimary:
        lang === 'hi'
          ? `ऐप बिल (${data.appPendingUdharBills.length})`
          : `App Bills (${data.appPendingUdharBills.length})`,
      tabSecondary:
        lang === 'hi'
          ? `पैड बिल (${data.padPendingUdharBills.length})`
          : `Pad Bills (${data.padPendingUdharBills.length})`,
    },
    jama: {
      gradient: 'from-teal-700 via-emerald-800 to-slate-900',
      dateHeaderBg: 'from-teal-900 via-emerald-900 to-slate-900',
      badgeBg: 'bg-teal-500/20 border-teal-400/30 text-teal-200',
      label: lang === 'hi' ? 'JAMA (उधार वसूली) विवरण' : 'Udhar Recovered (Jama) Details',
      total: data.jamaTotal,
      box1Label: lang === 'hi' ? 'नकद वसूली (Cash Jama)' : 'Cash Recovery',
      box1Amount: data.cashRecoveryTotal,
      box1Count: `${data.cashRecoveries.length} ${lang === 'hi' ? 'पेमेंट' : 'Payments'}`,
      box2Label: lang === 'hi' ? 'UPI वसूली (UPI Jama)' : 'UPI Recovery',
      box2Amount: data.upiRecoveryTotal,
      box2Count: `${data.upiRecoveries.length} ${lang === 'hi' ? 'पेमेंट' : 'Payments'}`,
      tabAll:
        lang === 'hi'
          ? `सभी वसूली (${data.allJamaRecoveries.length})`
          : `All Jama (${data.allJamaRecoveries.length})`,
      tabPrimary:
        lang === 'hi'
          ? `नकद (${data.cashRecoveries.length})`
          : `Cash (${data.cashRecoveries.length})`,
      tabSecondary:
        lang === 'hi'
          ? `UPI (${data.upiRecoveries.length})`
          : `UPI (${data.upiRecoveries.length})`,
    },
  }[mode];

  // Build filtered list for Cash / UPI / Jama
  const getTransactionList = (): UnifiedTransactionItem[] => {
    let list: UnifiedTransactionItem[] = [];

    const contraItemsForMode = (targetMode: 'cash' | 'upi'): UnifiedTransactionItem[] =>
      paymentTransfers
        .filter((t) => t.kind === 'balance_contra')
        .map((t) => {
          const isInflow = t.toMode === targetMode;
          return {
            id: `contra-${t.id}`,
            kind: 'contra_transfer' as const,
            transferId: t.id,
            billNumber: `${t.fromMode.toUpperCase()} ➔ ${t.toMode.toUpperCase()}`,
            customerName:
              lang === 'hi'
                ? isInflow
                  ? `${t.fromMode.toUpperCase()} से ${t.toMode.toUpperCase()} में ट्रांसफर आया`
                  : `${t.fromMode.toUpperCase()} से ${t.toMode.toUpperCase()} में ट्रांसफर किया`
                : isInflow
                ? `Transferred IN from ${t.fromMode.toUpperCase()}`
                : `Transferred OUT to ${t.toMode.toUpperCase()}`,
            amount: t.amount,
            isOutflow: !isInflow,
            paymentMethod: targetMode,
            timestamp: t.createdAt,
            notes: t.notes,
            isPadBill: false,
            itemsCount: 0,
          };
        });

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
      else list = [...directItems, ...data.cashRecoveries, ...contraItemsForMode('cash')];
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
      else list = [...directItems, ...data.upiRecoveries, ...contraItemsForMode('upi')];
    } else if (mode === 'jama') {
      if (subFilter === 'primary') list = data.cashRecoveries;
      else if (subFilter === 'secondary') list = data.upiRecoveries;
      else list = data.allJamaRecoveries;
    }

    if (searchQuery.trim()) {
      list = list.filter((item) => {
        const dateHeader = formatDateGroupHeader(getLocalDateKey(item.timestamp), lang);
        return matchesSpaceInsensitive(
          searchQuery,
          item.customerName,
          item.customerPhone,
          item.billNumber,
          item.notes,
          dateHeader
        );
      });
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
      list = list.filter((b) => {
        const dateHeader = formatDateGroupHeader(getLocalDateKey(b.createdAt), lang);
        return matchesSpaceInsensitive(
          searchQuery,
          b.customerName,
          b.customerPhone,
          b.billNumber,
          b.padNotes,
          dateHeader
        );
      });
    }

    return [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  };

  const transactionList = mode !== 'udhar' ? getTransactionList() : [];
  const udharBillList = mode === 'udhar' ? getPendingUdharList() : [];

  // Group transactions by Date for Cash / UPI / Jama
  const transactionDateGroups = useMemo(() => {
    if (mode === 'udhar') return [];
    const groups: {
      dateKey: string;
      totalAmount: number;
      items: UnifiedTransactionItem[];
    }[] = [];
    const map = new Map<
      string,
      { dateKey: string; totalAmount: number; items: UnifiedTransactionItem[] }
    >();
    transactionList.forEach((item) => {
      const dKey = getLocalDateKey(item.timestamp);
      let grp = map.get(dKey);
      if (!grp) {
        grp = { dateKey: dKey, totalAmount: 0, items: [] };
        map.set(dKey, grp);
        groups.push(grp);
      }
      grp.items.push(item);
      grp.totalAmount += item.isOutflow ? -item.amount : item.amount;
    });
    return groups;
  }, [transactionList, mode]);

  // Group Udhar bills by Date for Udhar mode
  const udharDateGroups = useMemo(() => {
    if (mode !== 'udhar') return [];
    const groups: {
      dateKey: string;
      totalDue: number;
      items: Bill[];
    }[] = [];
    const map = new Map<string, { dateKey: string; totalDue: number; items: Bill[] }>();
    udharBillList.forEach((bill) => {
      const dKey = getLocalDateKey(bill.createdAt);
      let grp = map.get(dKey);
      if (!grp) {
        grp = { dateKey: dKey, totalDue: 0, items: [] };
        map.set(dKey, grp);
        groups.push(grp);
      }
      grp.items.push(bill);
      const paid = bill.paidAmount || 0;
      const due = Math.max(0, bill.totalAmount - paid);
      grp.totalDue += due;
    });
    return groups;
  }, [udharBillList, mode]);

  const activeDateKeys =
    mode === 'udhar'
      ? udharDateGroups.map((g) => g.dateKey)
      : transactionDateGroups.map((g) => g.dateKey);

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

  const handleConfirmBalanceTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateBalanceTransfer || (mode !== 'cash' && mode !== 'upi')) return;
    const amt = Number(transferAmountInput);
    if (!amt || amt <= 0) return;

    const fromMode: 'cash' | 'upi' = mode === 'upi' ? 'upi' : 'cash';
    const toMode: 'cash' | 'upi' = mode === 'upi' ? 'cash' : 'upi';

    onCreateBalanceTransfer({
      fromMode,
      toMode,
      amount: amt,
      notes: transferNoteInput.trim() || undefined,
    });
    setTransferAmountInput('');
    setTransferNoteInput('');
    setIsTransferFormOpen(false);
  };

  const parsedTransferAmt = Math.max(0, Number(transferAmountInput) || 0);
  const previewCashAfter =
    mode === 'upi'
      ? data.totalCash + parsedTransferAmt
      : data.totalCash - parsedTransferAmt;
  const previewUpiAfter =
    mode === 'upi'
      ? data.totalUpi - parsedTransferAmt
      : data.totalUpi + parsedTransferAmt;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Colored Summary Banner */}
        <div className={`bg-gradient-to-r ${headerConfig.gradient} p-4 text-white shrink-0`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/80 block">
                {headerConfig.label}
              </span>
              <h3 className="text-2xl font-black tracking-tight mt-0.5">
                ₹{headerConfig.total.toLocaleString('en-IN')}
              </h3>
              {(mode === 'cash' || mode === 'upi') && data.netContraCashDelta !== 0 && (
                <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-white/15 text-[10px] font-bold text-amber-200">
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>
                    {mode === 'cash'
                      ? data.netContraCashDelta > 0
                        ? `+₹${data.netContraCashDelta.toLocaleString('en-IN')} UPI से ट्रांसफर जुड़ा`
                        : `-₹${Math.abs(data.netContraCashDelta).toLocaleString('en-IN')} UPI में ट्रांसफर गया`
                      : data.netContraCashDelta > 0
                      ? `-₹${data.netContraCashDelta.toLocaleString('en-IN')} Cash में ट्रांसफर गया`
                      : `+₹${Math.abs(data.netContraCashDelta).toLocaleString('en-IN')} Cash से ट्रांसफर जुड़ा`}
                  </span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Transfer to Cash / Transfer to UPI & History Action Bar inside Banner */}
          {(mode === 'cash' || mode === 'upi') && (
            <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-white/15">
              <button
                type="button"
                onClick={() => {
                  setIsTransferFormOpen((prev) => !prev);
                  setIsHistoryOpen(false);
                }}
                className={`flex-1 py-2 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer ${
                  isTransferFormOpen
                    ? 'bg-amber-400 text-slate-950 ring-2 ring-white'
                    : mode === 'upi'
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-blue-500 hover:bg-blue-400 text-white'
                }`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {mode === 'upi'
                    ? lang === 'hi'
                      ? 'Transfer to Cash (नकद में भेजें)'
                      : 'Transfer to Cash'
                    : lang === 'hi'
                    ? 'Transfer to UPI (UPI में भेजें)'
                    : 'Transfer to UPI'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsHistoryOpen((prev) => !prev);
                  setIsTransferFormOpen(false);
                }}
                className={`py-2 px-3 rounded-xl font-extrabold text-xs flex items-center gap-1.5 border transition active:scale-95 cursor-pointer shrink-0 ${
                  isHistoryOpen
                    ? 'bg-white text-slate-900 border-white'
                    : 'bg-black/25 hover:bg-black/40 text-white border-white/20'
                }`}
                title={lang === 'hi' ? 'ट्रांसफर हिस्ट्री देखें' : 'View Transfer History'}
              >
                <History className="w-3.5 h-3.5" />
                <span>
                  {lang === 'hi' ? 'हिस्ट्री' : 'History'} ({paymentTransfers.length})
                </span>
              </button>
            </div>
          )}

          {/* 2 Interactive Breakdown Boxes inside Banner */}
          <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2.5 border-t border-white/15">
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

        {/* INLINE BALANCE TRANSFER PANEL (UPI -> CASH OR CASH -> UPI) */}
        {isTransferFormOpen && (mode === 'cash' || mode === 'upi') && (
          <form
            onSubmit={handleConfirmBalanceTransfer}
            className="p-3 bg-amber-50/90 dark:bg-slate-800 border-b-2 border-amber-400 dark:border-amber-500 space-y-2.5 shrink-0 animate-in fade-in"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                    mode === 'upi'
                      ? 'bg-blue-600 text-white'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {mode === 'upi' ? 'UPI (ऑनलाइन)' : 'CASH (नकद)'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                    mode === 'upi'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-blue-600 text-white'
                  }`}
                >
                  {mode === 'upi' ? 'CASH (नकद)' : 'UPI (ऑनलाइन)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsTransferFormOpen(false)}
                className="text-[10px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                {lang === 'hi' ? 'बंद करें ✕' : 'Close ✕'}
              </button>
            </div>

            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              {mode === 'upi'
                ? lang === 'hi'
                  ? 'UPI से नकद (Cash) में रकम ट्रांसफर करें — UPI घटेगा और Cash बढ़ेगा (कुल बैलेंस वही रहेगा)।'
                  : 'Transfer amount from UPI to Cash — UPI decreases and Cash increases (Total balance stays identical).'
                : lang === 'hi'
                ? 'नकद (Cash) से UPI में रकम ट्रांसफर करें — Cash घटेगा और UPI बढ़ेगा (कुल बैलेंस वही रहेगा)।'
                : 'Transfer amount from Cash to UPI — Cash decreases and UPI increases (Total balance stays identical).'}
            </p>

            {/* Quick Preset Amount Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {[500, 1000, 2000, 5000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTransferAmountInput(String(preset))}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[10px] font-extrabold text-slate-800 dark:text-slate-200 hover:border-amber-500 shrink-0"
                >
                  ₹{preset.toLocaleString('en-IN')}
                </button>
              ))}
              {headerConfig.total > 0 && (
                <button
                  type="button"
                  onClick={() => setTransferAmountInput(String(headerConfig.total))}
                  className="px-2 py-1 rounded-lg bg-amber-200/80 dark:bg-amber-950 border border-amber-400 text-[10px] font-black text-amber-950 dark:text-amber-200 shrink-0"
                >
                  {lang === 'hi' ? 'पूरा बैलेंस' : 'Full'} (₹{headerConfig.total.toLocaleString('en-IN')})
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs font-black text-slate-400">₹</span>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={transferAmountInput}
                  onChange={(e) => setTransferAmountInput(e.target.value)}
                  placeholder={lang === 'hi' ? 'ट्रांसफर राशि (Amount)' : 'Transfer Amount'}
                  className="w-full pl-7 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>
              <input
                type="text"
                value={transferNoteInput}
                onChange={(e) => setTransferNoteInput(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'रिमार्क / नोट (वैकल्पिक)'
                    : 'Note / Remark (optional)'
                }
                className="w-full px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* Live Balance Conservation Preview */}
            {parsedTransferAmt > 0 && (
              <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 grid grid-cols-2 gap-2 text-[10px]">
                <div>
                  <span className="text-slate-500 font-bold block">CASH (नकद):</span>
                  <span className="font-black text-emerald-600 dark:text-emerald-400">
                    ₹{data.totalCash.toLocaleString('en-IN')} ➔ ₹{previewCashAfter.toLocaleString('en-IN')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 font-bold block">UPI (ऑनलाइन):</span>
                  <span className="font-black text-blue-600 dark:text-blue-400">
                    ₹{data.totalUpi.toLocaleString('en-IN')} ➔ ₹{previewUpiAfter.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={!parsedTransferAmt || parsedTransferAmt <= 0}
              className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-xs rounded-xl shadow-xs active:scale-95 transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>
                {mode === 'upi'
                  ? lang === 'hi'
                    ? `₹${parsedTransferAmt.toLocaleString('en-IN')} UPI से Cash में ट्रांसफर करें`
                    : `Transfer ₹${parsedTransferAmt.toLocaleString('en-IN')} from UPI to Cash`
                  : lang === 'hi'
                  ? `₹${parsedTransferAmt.toLocaleString('en-IN')} Cash से UPI में ट्रांसफर करें`
                  : `Transfer ₹${parsedTransferAmt.toLocaleString('en-IN')} from Cash to UPI`}
              </span>
            </button>
          </form>
        )}

        {/* TRANSFER HISTORY PANEL */}
        {isHistoryOpen && (
          <div className="p-3 bg-slate-100 dark:bg-slate-800/95 border-b-2 border-indigo-500 max-h-64 overflow-y-auto space-y-2 shrink-0 animate-in fade-in">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>
                  {lang === 'hi'
                    ? `UPI ⇄ Cash ट्रांसफर हिस्ट्री (${paymentTransfers.length})`
                    : `UPI ⇄ Cash Transfer History (${paymentTransfers.length})`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setIsHistoryOpen(false)}
                className="text-[10px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                {lang === 'hi' ? 'बंद करें ✕' : 'Close ✕'}
              </button>
            </div>

            {paymentTransfers.length === 0 ? (
              <div className="p-4 text-center text-slate-500 dark:text-slate-400 text-xs font-semibold bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                {lang === 'hi'
                  ? 'अभी तक कोई UPI ⇄ Cash ट्रांसफर नहीं हुआ है।'
                  : 'No UPI ⇄ Cash transfers recorded yet.'}
              </div>
            ) : (
              <div className="space-y-1.5">
                {paymentTransfers.map((tr) => (
                  <div
                    key={tr.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                            tr.toMode === 'cash'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                          }`}
                        >
                          {tr.fromMode.toUpperCase()} ➔ {tr.toMode.toUpperCase()}
                        </span>
                        <span className="font-black text-slate-900 dark:text-white">
                          ₹{tr.amount.toLocaleString('en-IN')}
                        </span>
                        {tr.billNumber && (
                          <span className="text-[10px] font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            #{tr.billNumber}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {tr.customerName ? `${tr.customerName} • ` : ''}
                        {formatDateTimeShort(tr.createdAt)}
                      </div>
                      {tr.notes && (
                        <div className="text-[10px] text-slate-600 dark:text-slate-300 font-medium truncate mt-0.5">
                          💬 {tr.notes}
                        </div>
                      )}
                    </div>

                    {onUndoPaymentTransfer && (
                      <button
                        type="button"
                        onClick={() => onUndoPaymentTransfer(tr.id)}
                        className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[10px] font-black flex items-center gap-1 shrink-0 active:scale-95 transition cursor-pointer"
                        title={lang === 'hi' ? 'ट्रांसफर वापस पलटें (Undo)' : 'Undo Transfer'}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{lang === 'hi' ? 'वापस पलटें' : 'Undo'}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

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

          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'ग्राहक नाम, बिल नं या तारीख से खोजें...'
                    : 'Search customer, bill #, or date...'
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

            {activeDateKeys.length > 0 && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={expandAllDates}
                  className="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-emerald-400 transition"
                  title={lang === 'hi' ? 'सभी तारीख खोलें' : 'Expand All Dates'}
                >
                  {lang === 'hi' ? 'सब खोलें' : 'Expand'}
                </button>
                <button
                  type="button"
                  onClick={collapseAllDates}
                  className="px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-200 hover:border-slate-400 transition"
                  title={lang === 'hi' ? 'सभी तारीख बंद करें' : 'Collapse All Dates'}
                >
                  {lang === 'hi' ? 'सब बंद' : 'Collapse'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Date-Grouped Transactions / Bills List */}
        <div className="p-3 overflow-y-auto flex-1 space-y-3 text-xs">
          {mode === 'udhar' ? (
            udharDateGroups.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-75" />
                <p className="font-bold text-xs">
                  {lang === 'hi' ? 'कोई बाकी उधार बिल नहीं है!' : 'No pending Udhar bills found!'}
                </p>
              </div>
            ) : (
              udharDateGroups.map((group) => {
                const isCollapsed = Boolean(collapsedDates[group.dateKey]);
                return (
                  <div
                    key={group.dateKey}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-900/50 shadow-2xs"
                  >
                    {/* Collapsible Date Header */}
                    <button
                      type="button"
                      onClick={() => toggleDateCollapse(group.dateKey)}
                      className={`w-full bg-gradient-to-r ${headerConfig.dateHeaderBg} text-white px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Calendar className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span className="text-xs font-black tracking-wide truncate">
                          {formatDateGroupHeader(group.dateKey, lang)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-bold bg-white/15 px-2 py-0.5 rounded-full text-amber-100">
                          {group.items.length} {lang === 'hi' ? 'बिल' : 'Bills'}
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
                                    <span className="font-bold text-slate-700 dark:text-slate-300">
                                      {formatTimeOnly(bill.createdAt)}
                                    </span>
                                    <span>•</span>
                                    <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                                      {bill.billNumber}
                                    </span>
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
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )
          ) : transactionDateGroups.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              <Wallet className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="font-bold text-xs">
                {lang === 'hi' ? 'कोई एंट्री नहीं मिली।' : 'No matching transactions found.'}
              </p>
            </div>
          ) : (
            transactionDateGroups.map((group) => {
              const isCollapsed = Boolean(collapsedDates[group.dateKey]);
              return (
                <div
                  key={group.dateKey}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-900/50 shadow-2xs"
                >
                  {/* Collapsible Date Header */}
                  <button
                    type="button"
                    onClick={() => toggleDateCollapse(group.dateKey)}
                    className={`w-full bg-gradient-to-r ${headerConfig.dateHeaderBg} text-white px-3.5 py-2.5 flex items-center justify-between text-left cursor-pointer hover:opacity-95 transition`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Calendar className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                      <span className="text-xs font-black tracking-wide truncate">
                        {formatDateGroupHeader(group.dateKey, lang)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-bold bg-white/15 px-2 py-0.5 rounded-full text-slate-100">
                        {group.items.length} {lang === 'hi' ? 'एंट्री' : 'Entries'}
                      </span>
                      <span className="text-xs font-black text-emerald-300">
                        {group.totalAmount >= 0
                          ? `+₹${group.totalAmount.toLocaleString('en-IN')}`
                          : `-₹${Math.abs(group.totalAmount).toLocaleString('en-IN')}`}
                      </span>
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4 text-slate-200" />
                      ) : (
                        <ChevronUp className="w-4 h-4 text-slate-200" />
                      )}
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="p-2 space-y-2">
                      {group.items.map((item) => {
                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              if (item.kind === 'contra_transfer') return;
                              if (item.kind === 'direct_bill' && item.bill && onViewBill) {
                                onClose();
                                onViewBill(item.bill);
                              } else if (onOpenCustomerLedger) {
                                onClose();
                                onOpenCustomerLedger(item.customerName, item.customerPhone);
                              } else if (item.bill && onViewBill) {
                                onClose();
                                onViewBill(item.bill);
                              }
                            }}
                            className={`p-3 rounded-xl bg-white dark:bg-slate-800/90 shadow-2xs transition flex items-start justify-between gap-2.5 ${
                              item.kind === 'contra_transfer'
                                ? 'border-2 border-indigo-300 dark:border-indigo-700'
                                : item.kind === 'udhar_recovery'
                                ? 'border-2 border-orange-400 dark:border-orange-500 hover:border-orange-600 cursor-pointer'
                                : 'border border-slate-200 dark:border-slate-700/80 hover:border-emerald-400 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <div
                                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                                  item.kind === 'contra_transfer'
                                    ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400'
                                    : item.kind === 'direct_bill'
                                    ? item.paymentMethod === 'upi'
                                      ? 'bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400'
                                      : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-orange-100 dark:bg-orange-950 text-orange-600 dark:text-orange-400'
                                }`}
                              >
                                {item.kind === 'contra_transfer' ? (
                                  <ArrowLeftRight className="w-4 h-4" />
                                ) : item.kind === 'direct_bill' ? (
                                  <FileText className="w-4 h-4" />
                                ) : (
                                  <ArrowDownRight className="w-4 h-4" />
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {item.kind === 'contra_transfer' ? (
                                    <span className="font-black text-slate-900 dark:text-white text-xs">
                                      {item.customerName}
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (onOpenCustomerLedger) {
                                          onClose();
                                          onOpenCustomerLedger(
                                            item.customerName,
                                            item.customerPhone
                                          );
                                        }
                                      }}
                                      className="font-black text-slate-900 dark:text-white hover:text-teal-600 dark:hover:text-teal-400 hover:underline text-xs truncate text-left cursor-pointer"
                                    >
                                      {item.customerName || 'Cash Customer'}
                                    </button>
                                  )}

                                  <span
                                    className={`px-1.5 py-0.2 rounded text-[9px] font-black uppercase ${
                                      item.kind === 'contra_transfer'
                                        ? 'bg-indigo-600 text-white'
                                        : item.kind === 'direct_bill'
                                        ? item.paymentMethod === 'upi'
                                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                        : 'bg-orange-500 text-white'
                                    }`}
                                  >
                                    {item.kind === 'contra_transfer'
                                      ? item.billNumber
                                      : item.kind === 'direct_bill'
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
                                  <span className="font-bold text-slate-700 dark:text-slate-300">
                                    {formatTimeOnly(item.timestamp)}
                                  </span>
                                  <span>•</span>
                                  <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                                    {item.billNumber}
                                  </span>
                                </div>

                                {item.notes && (
                                  <div className="mt-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700/70 text-[10px] font-semibold text-slate-700 dark:text-slate-300 truncate">
                                    💬 {item.notes}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="text-right shrink-0 flex flex-col items-end gap-1">
                              <div
                                className={`text-sm font-black ${
                                  item.isOutflow
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : item.kind === 'udhar_recovery'
                                    ? 'text-orange-600 dark:text-orange-400'
                                    : item.paymentMethod === 'upi'
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {item.isOutflow ? '-' : '+'}₹{item.amount.toLocaleString('en-IN')}
                              </div>

                              {item.kind === 'contra_transfer' &&
                                item.transferId &&
                                onUndoPaymentTransfer && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (item.transferId) onUndoPaymentTransfer(item.transferId);
                                    }}
                                    className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[9px] font-black flex items-center gap-1"
                                  >
                                    <RotateCcw className="w-2.5 h-2.5" />
                                    <span>{lang === 'hi' ? 'वापस पलटें' : 'Undo'}</span>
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
            })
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
