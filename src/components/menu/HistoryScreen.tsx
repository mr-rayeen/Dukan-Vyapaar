import React, { useMemo, useState } from 'react';
import {
  ActivityCategory,
  ActivityHistoryRecord,
  Bill,
  Expense,
  PaymentTransferRecord,
  StockMovement,
  SupplierPurchase,
} from '../../types';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Eye,
  FileText,
  GitMerge,
  History,
  IndianRupee,
  Package,
  PlusCircle,
  ReceiptText,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';

interface HistoryScreenProps {
  activityHistory: ActivityHistoryRecord[];
  bills: Bill[];
  movements: StockMovement[];
  purchases: SupplierPurchase[];
  expenses: Expense[];
  paymentTransfers: PaymentTransferRecord[];
  onBack: () => void;
  onViewBill?: (bill: Bill) => void;
  lang: 'hi' | 'en';
}

type FilterTab = 'all' | ActivityCategory;

export const HistoryScreen: React.FC<HistoryScreenProps> = ({
  activityHistory,
  bills,
  movements,
  purchases,
  expenses,
  paymentTransfers,
  onBack,
  onViewBill,
  lang,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<FilterTab>('all');

  // Merge explicit activityHistory records with synthesized historical records from existing bills, edits, payments, stock movements, purchases, and expenses
  const allTimelineEvents = useMemo(() => {
    const map = new Map<string, ActivityHistoryRecord>();

    // 1. Add all explicitly tracked live activity records first
    activityHistory.forEach((rec) => {
      if (rec && rec.id) {
        map.set(rec.id, rec);
      }
    });

    // Helper to check if an explicit log already covers a given reference key
    const coveredKeys = new Set<string>();
    activityHistory.forEach((rec) => {
      if (rec.referenceId) {
        coveredKeys.add(`${rec.actionType}:${rec.referenceId}`);
      }
    });

    // 2. Backfill from Bills (Bill creation, Bill edit logs, and Udhar payment collections)
    bills.forEach((bill) => {
      const billCreateKey = `bill_created:${bill.id}`;
      if (!coveredKeys.has(billCreateKey)) {
        const totalLadi = bill.items.reduce((s, it) => s + (it.totalPieces || 0), 0);
        const itemPreview = bill.items
          .slice(0, 4)
          .map((it) => `${it.productName} (${it.cartonQty > 0 ? `${it.cartonQty}B ` : ''}${it.pieceQty}L)`)
          .join(', ');

        map.set(`synth-bill-${bill.id}`, {
          id: `synth-bill-${bill.id}`,
          category: 'billing',
          actionType: 'bill_created',
          title: `${bill.isOldPadBill ? 'Old Pad Udhar Bill' : 'Sale Bill'} #${bill.billNumber}`,
          titleHi: `${bill.isOldPadBill ? 'पैड उधार बिल' : 'नया बिक्री बिल'} #${bill.billNumber}`,
          description: `Customer: ${bill.customerName || 'Cash Customer'} • ${bill.items.length} items (${totalLadi} Ladi)`,
          descriptionHi: `ग्राहक: ${bill.customerName || 'Cash Customer'} • ${bill.items.length} आइटम (${totalLadi} लड़ी)`,
          amount: bill.totalAmount,
          paymentMethod: bill.paymentMethod,
          referenceId: bill.id,
          referenceNumber: bill.billNumber,
          customerName: bill.customerName,
          details: itemPreview ? [itemPreview] : undefined,
          timestamp: bill.createdAt,
        });
      }

      // Bill Edit History logs
      if (Array.isArray(bill.editHistory) && bill.editHistory.length > 0) {
        bill.editHistory.forEach((editLog) => {
          const editKey = `bill_edited:${editLog.id}`;
          if (!coveredKeys.has(editKey)) {
            const changeLines = (editLog.changes || []).map(
              (c) => `${c.field}: ${c.oldValue} → ${c.newValue}`
            );
            map.set(`synth-edit-${bill.id}-${editLog.id}`, {
              id: `synth-edit-${bill.id}-${editLog.id}`,
              category: 'edit',
              actionType: 'bill_edited',
              title: `Bill Edited #${bill.billNumber}`,
              titleHi: `बिल एडिट किया गया #${bill.billNumber}`,
              description: `Customer: ${bill.customerName || 'Cash Customer'} • ${changeLines.length} change(s)`,
              descriptionHi: `ग्राहक: ${bill.customerName || 'Cash Customer'} • ${changeLines.length} बदलाव किए गए`,
              amount: bill.totalAmount,
              paymentMethod: bill.paymentMethod,
              referenceId: bill.id,
              referenceNumber: bill.billNumber,
              customerName: bill.customerName,
              details: changeLines,
              timestamp: editLog.editedAt || bill.lastEditedAt || bill.updatedAt || bill.createdAt,
            });
          }
        });
      }

      // Payment Collections on this Bill
      if (Array.isArray(bill.payments) && bill.payments.length > 0) {
        bill.payments.forEach((pay, idx) => {
          const payId = pay.id || `${bill.id}-pay-${idx}`;
          const payKey = `payment_collected:${payId}`;
          if (!coveredKeys.has(payKey)) {
            map.set(`synth-pay-${payId}`, {
              id: `synth-pay-${payId}`,
              category: 'payment',
              actionType: 'payment_collected',
              title: `Payment Collected (#${pay.billNumber || bill.billNumber})`,
              titleHi: `पेमेंट / उधार वसूली (#${pay.billNumber || bill.billNumber})`,
              description: `${pay.customerName || bill.customerName} • Received via ${(pay.paymentMethod || 'cash').toUpperCase()}${
                pay.notes ? ` • ${pay.notes}` : ''
              }`,
              descriptionHi: `${pay.customerName || bill.customerName} • ${(pay.paymentMethod || 'cash').toUpperCase()} से जमा${
                pay.notes ? ` • ${pay.notes}` : ''
              }`,
              amount: pay.amount,
              paymentMethod: pay.paymentMethod,
              referenceId: bill.id,
              referenceNumber: pay.billNumber || bill.billNumber,
              customerName: pay.customerName || bill.customerName,
              timestamp: pay.createdAt || pay.date || bill.updatedAt || bill.createdAt,
            });
          }
        });
      }
    });

    // 3. Backfill from Payment Transfers (UPI <-> Cash switches / contra transfers)
    paymentTransfers.forEach((trf) => {
      const trfKey = `payment_transferred:${trf.id}`;
      if (!coveredKeys.has(trfKey)) {
        map.set(`synth-trf-${trf.id}`, {
          id: `synth-trf-${trf.id}`,
          category: 'payment',
          actionType: 'payment_transferred',
          title: `Payment Transfer: ${trf.fromMode.toUpperCase()} → ${trf.toMode.toUpperCase()}`,
          titleHi: `पेमेंट ट्रांसफर: ${trf.fromMode.toUpperCase()} → ${trf.toMode.toUpperCase()}`,
          description:
            trf.notes ||
            `${trf.customerName ? `${trf.customerName} • ` : ''}${
              trf.billNumber ? `Bill #${trf.billNumber}` : 'Balance Transfer'
            }`,
          descriptionHi:
            trf.notes ||
            `${trf.customerName ? `${trf.customerName} • ` : ''}${
              trf.billNumber ? `बिल #${trf.billNumber}` : 'बैलेंस ट्रांसफर'
            }`,
          amount: trf.amount,
          paymentMethod: trf.toMode,
          referenceId: trf.billId || trf.id,
          referenceNumber: trf.billNumber,
          customerName: trf.customerName,
          timestamp: trf.createdAt,
        });
      }
    });

    // 4. Backfill from Supplier Purchases
    purchases.forEach((pur) => {
      const purKey = `purchase_added:${pur.id}`;
      if (!coveredKeys.has(purKey)) {
        const itemSummary = pur.items
          .slice(0, 4)
          .map((it) => `${it.productName} (+${it.cartonQty}B${it.pieceQty > 0 ? ` ${it.pieceQty}L` : ''})`)
          .join(', ');
        map.set(`synth-pur-${pur.id}`, {
          id: `synth-pur-${pur.id}`,
          category: 'purchase',
          actionType: 'purchase_added',
          title: `Supplier Purchase #${pur.invoiceNumber}`,
          titleHi: `सप्लायर खरीद बिल #${pur.invoiceNumber}`,
          description: `Supplier: ${pur.supplierName} • ${pur.items.length} items added to stock`,
          descriptionHi: `सप्लायर: ${pur.supplierName} • ${pur.items.length} आइटम स्टॉक में जुड़े`,
          amount: pur.totalAmount,
          referenceId: pur.id,
          referenceNumber: pur.invoiceNumber,
          details: itemSummary ? [itemSummary] : undefined,
          timestamp: pur.scannedAt,
        });
      }
    });

    // 5. Backfill from Shop Expenses
    expenses.forEach((exp) => {
      const expKey = `expense_added:${exp.id}`;
      if (!coveredKeys.has(expKey)) {
        map.set(`synth-exp-${exp.id}`, {
          id: `synth-exp-${exp.id}`,
          category: 'expense',
          actionType: 'expense_added',
          title: `Shop Expense: ${exp.title}`,
          titleHi: `दुकान खर्च: ${exp.title}`,
          description: `Category: ${exp.category.toUpperCase()}${exp.notes ? ` • ${exp.notes}` : ''}`,
          descriptionHi: `कैटेगरी: ${exp.category.toUpperCase()}${exp.notes ? ` • ${exp.notes}` : ''}`,
          amount: exp.amount,
          paymentMethod: exp.paymentMethod,
          referenceId: exp.id,
          timestamp: exp.createdAt || exp.date,
        });
      }
    });

    // 6. Backfill from non-sale Stock Movements (Restocks, Audits, Merges, Opening Stock)
    movements.forEach((mov) => {
      if (mov.type === 'sale') return; // Already covered by bill creation
      const movKey = `stock_added:${mov.id}`;
      const auditKey = `stock_audited:${mov.id}`;
      const mergeKey = `stock_merged:${mov.id}`;
      if (
        coveredKeys.has(movKey) ||
        coveredKeys.has(auditKey) ||
        coveredKeys.has(mergeKey)
      ) {
        return;
      }

      const isAudit = mov.notes?.toLowerCase().includes('audit') || mov.referenceId?.startsWith('AUD-');
      const isMerge = mov.notes?.toLowerCase().includes('merged');
      const sign = mov.totalPiecesDelta >= 0 ? '+' : '';

      map.set(`synth-mov-${mov.id}`, {
        id: `synth-mov-${mov.id}`,
        category: 'inventory',
        actionType: isAudit ? 'stock_audited' : isMerge ? 'stock_merged' : 'stock_added',
        title: isAudit
          ? `Stock Audit: ${mov.productName}`
          : isMerge
          ? `Stock Merged: ${mov.productName}`
          : `Stock Updated: ${mov.productName}`,
        titleHi: isAudit
          ? `स्टॉक ऑडिट: ${mov.productName}`
          : isMerge
          ? `स्टॉक मर्ज: ${mov.productName}`
          : `स्टॉक अपडेट: ${mov.productName}`,
        description: `${sign}${mov.totalPiecesDelta} Ladi (${mov.cartonQty} Box, ${mov.pieceQty} Ladi) • Balance: ${mov.remainingTotalPieces} Ladi${
          mov.notes ? ` • ${mov.notes}` : ''
        }`,
        descriptionHi: `${sign}${mov.totalPiecesDelta} लड़ी (${mov.cartonQty} बॉक्स, ${mov.pieceQty} लड़ी) • कुल स्टॉक: ${mov.remainingTotalPieces} लड़ी${
          mov.notes ? ` • ${mov.notes}` : ''
        }`,
        referenceId: mov.referenceId || mov.productId,
        referenceNumber: mov.referenceId,
        timestamp: mov.timestamp,
      });
    });

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [activityHistory, bills, movements, purchases, expenses, paymentTransfers]);

  // Filter events by category and search query
  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTimelineEvents.filter((ev) => {
      if (activeCategory !== 'all' && ev.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        ev.title,
        ev.titleHi,
        ev.description,
        ev.descriptionHi,
        ev.customerName,
        ev.referenceNumber,
        ...(ev.details || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allTimelineEvents, activeCategory, searchQuery]);

  // Group filtered events date-wise (YYYY-MM-DD local date)
  const groupedByDate = useMemo(() => {
    const groups: Array<{
      dateKey: string;
      dateLabel: string;
      events: ActivityHistoryRecord[];
    }> = [];
    const groupMap = new Map<string, ActivityHistoryRecord[]>();

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterdayKey = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(yest.getDate()).padStart(2, '0')}`;

    filteredEvents.forEach((ev) => {
      const d = new Date(ev.timestamp);
      const validDate = isNaN(d.getTime()) ? new Date() : d;
      const key = `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(validDate.getDate()).padStart(2, '0')}`;

      if (!groupMap.has(key)) {
        groupMap.set(key, []);
      }
      groupMap.get(key)!.push(ev);
    });

    const sortedKeys = Array.from(groupMap.keys()).sort((a, b) => b.localeCompare(a));

    sortedKeys.forEach((key) => {
      const [yr, mo, dy] = key.split('-').map(Number);
      const dateObj = new Date(yr, (mo || 1) - 1, dy || 1);
      const formattedDate = dateObj.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        weekday: 'short',
      });

      let label = formattedDate;
      if (key === todayKey) {
        label = lang === 'hi' ? `आज (Today) • ${formattedDate}` : `Today • ${formattedDate}`;
      } else if (key === yesterdayKey) {
        label =
          lang === 'hi' ? `कल (Yesterday) • ${formattedDate}` : `Yesterday • ${formattedDate}`;
      }

      groups.push({
        dateKey: key,
        dateLabel: label,
        events: groupMap.get(key)!,
      });
    });

    return groups;
  }, [filteredEvents, lang]);

  const filterTabs: Array<{ key: FilterTab; labelEn: string; labelHi: string }> = [
    { key: 'all', labelEn: 'All History', labelHi: 'सभी हिस्ट्री' },
    { key: 'billing', labelEn: 'Billing', labelHi: 'बिलिंग' },
    { key: 'edit', labelEn: 'Edits', labelHi: 'एडिट / बदलाव' },
    { key: 'payment', labelEn: 'Collections & Payments', labelHi: 'पेमेंट व वसूली' },
    { key: 'inventory', labelEn: 'Stock & Inventory', labelHi: 'स्टॉक व गोदाम' },
    { key: 'purchase', labelEn: 'Purchase Bills', labelHi: 'सप्लायर खरीद' },
    { key: 'expense', labelEn: 'Expenses', labelHi: 'दुकान खर्च' },
  ];

  const getEventVisuals = (ev: ActivityHistoryRecord) => {
    switch (ev.actionType) {
      case 'bill_created':
        return {
          icon: ShoppingCart,
          badgeBg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
          iconBg: 'bg-emerald-600 text-white',
          tagEn: 'BILLING',
          tagHi: 'नया बिल',
        };
      case 'bill_edited':
        return {
          icon: Edit3,
          badgeBg: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
          iconBg: 'bg-amber-500 text-white',
          tagEn: 'EDITED',
          tagHi: 'बिल एडिट',
        };
      case 'bill_deleted':
        return {
          icon: Trash2,
          badgeBg: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
          iconBg: 'bg-rose-600 text-white',
          tagEn: 'DELETED',
          tagHi: 'बिल डिलीट',
        };
      case 'payment_collected':
        return {
          icon: IndianRupee,
          badgeBg: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300',
          iconBg: 'bg-teal-600 text-white',
          tagEn: 'COLLECTION',
          tagHi: 'पेमेंट वसूली',
        };
      case 'payment_transferred':
        return {
          icon: RefreshCw,
          badgeBg: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
          iconBg: 'bg-indigo-600 text-white',
          tagEn: 'TRANSFER',
          tagHi: 'कैश/UPI ट्रांसफर',
        };
      case 'product_added':
      case 'stock_added':
        return {
          icon: PlusCircle,
          badgeBg: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
          iconBg: 'bg-blue-600 text-white',
          tagEn: 'STOCK',
          tagHi: 'स्टॉक जुड़ा',
        };
      case 'product_edited':
        return {
          icon: Package,
          badgeBg: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
          iconBg: 'bg-sky-600 text-white',
          tagEn: 'ITEM EDIT',
          tagHi: 'आइटम अपडेट',
        };
      case 'product_deleted':
        return {
          icon: Trash2,
          badgeBg: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
          iconBg: 'bg-rose-600 text-white',
          tagEn: 'ITEM DELETED',
          tagHi: 'आइटम हटाया',
        };
      case 'stock_merged':
        return {
          icon: GitMerge,
          badgeBg: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300',
          iconBg: 'bg-purple-600 text-white',
          tagEn: 'MERGED',
          tagHi: 'स्टॉक मर्ज',
        };
      case 'stock_audited':
        return {
          icon: ClipboardCheck,
          badgeBg: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
          iconBg: 'bg-amber-600 text-white',
          tagEn: 'AUDIT',
          tagHi: 'स्टॉक ऑडिट',
        };
      case 'purchase_added':
      case 'purchase_deleted':
        return {
          icon: Truck,
          badgeBg: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
          iconBg: 'bg-violet-600 text-white',
          tagEn: 'PURCHASE',
          tagHi: 'खरीद बिल',
        };
      case 'expense_added':
      case 'expense_deleted':
        return {
          icon: Wallet,
          badgeBg: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
          iconBg: 'bg-rose-500 text-white',
          tagEn: 'EXPENSE',
          tagHi: 'दुकान खर्च',
        };
      default:
        return {
          icon: CheckCircle2,
          badgeBg: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300',
          iconBg: 'bg-slate-700 text-white',
          tagEn: 'ACTION',
          tagHi: 'गतिविधि',
        };
    }
  };

  return (
    <div className="space-y-3.5 pb-24 text-xs">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3 shadow-2xs">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 bg-slate-100 dark:bg-slate-700/70 px-3 py-2 rounded-xl active:scale-95 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{lang === 'hi' ? 'मेन्यू पर वापस' : 'Back to Menu'}</span>
        </button>
        <div className="text-right">
          <h2 className="text-sm font-black text-slate-900 dark:text-white leading-tight flex items-center justify-end gap-1.5">
            <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{lang === 'hi' ? 'पूरी हिस्ट्री (Activity History)' : 'Activity History'}</span>
          </h2>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
            {lang === 'hi'
              ? `तारीख अनुसार सभी बिलिंग, एडिट, पेमेंट व स्टॉक रिकॉर्ड (${allTimelineEvents.length})`
              : `Date-wise track of all billing, edits, collections & stock (${allTimelineEvents.length})`}
          </p>
        </div>
      </div>

      {/* Search & Category Filter Bar */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 shadow-2xs space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'बिल नंबर, ग्राहक का नाम, आइटम या एक्शन खोजें...'
                : 'Search bill no, customer name, item, or action...'
            }
            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-8 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {filterTabs.map((t) => {
            const isActive = activeCategory === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveCategory(t.key)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap shrink-0 transition active:scale-95 ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {lang === 'hi' ? t.labelHi : t.labelEn}
              </button>
            );
          })}
        </div>
      </div>

      {/* Date-wise Grouped Timeline */}
      {groupedByDate.length === 0 ? (
        <div className="bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-2">
          <History className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
            {lang === 'hi' ? 'कोई हिस्ट्री रिकॉर्ड नहीं मिला' : 'No history records found'}
          </p>
          <p className="text-[11px] text-slate-400">
            {lang === 'hi'
              ? 'जब भी आप बिल बनाएंगे, एडिट करेंगे, पेमेंट लेंगे या स्टॉक अपडेट करेंगे, यहाँ तारीख के साथ रिकॉर्ड हो जाएगा।'
              : 'All billing, edits, collections, and stock actions will appear here grouped by date.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <div key={group.dateKey} className="space-y-2">
              {/* Sticky Date Header */}
              <div className="sticky top-1 z-10 bg-slate-900/95 dark:bg-slate-800/95 text-white px-3.5 py-2 rounded-xl shadow-xs flex items-center justify-between gap-2 backdrop-blur-xs">
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="font-black text-xs tracking-wide">{group.dateLabel}</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-white/15 text-emerald-200 text-[10px] font-extrabold">
                  {group.events.length} {lang === 'hi' ? 'एक्शन' : 'Actions'}
                </span>
              </div>

              {/* Action Cards for this Date */}
              <div className="space-y-2">
                {group.events.map((ev) => {
                  const visuals = getEventVisuals(ev);
                  const IconComp = visuals.icon;
                  const timeStr = new Date(ev.timestamp).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  });

                  const linkedBill =
                    ev.referenceId &&
                    (ev.category === 'billing' || ev.category === 'edit' || ev.category === 'payment')
                      ? bills.find((b) => b.id === ev.referenceId || b.billNumber === ev.referenceNumber)
                      : undefined;

                  return (
                    <div
                      key={ev.id}
                      className="bg-white dark:bg-slate-800/95 border border-slate-200/90 dark:border-slate-700/80 rounded-2xl p-3 shadow-2xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${visuals.iconBg}`}
                          >
                            <IconComp className="w-4 h-4" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${visuals.badgeBg}`}
                              >
                                {lang === 'hi' ? visuals.tagHi : visuals.tagEn}
                              </span>
                              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-400">
                                {timeStr}
                              </span>
                              {ev.paymentMethod && (
                                <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                                  {ev.paymentMethod}
                                </span>
                              )}
                            </div>

                            <h4 className="font-black text-xs sm:text-sm text-slate-900 dark:text-white mt-1 leading-snug break-words">
                              {lang === 'hi' && ev.titleHi ? ev.titleHi : ev.title}
                            </h4>

                            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-0.5 leading-snug break-words">
                              {lang === 'hi' && ev.descriptionHi ? ev.descriptionHi : ev.description}
                            </p>
                          </div>
                        </div>

                        {/* Right Side Amount & View Bill Button */}
                        <div className="text-right shrink-0 flex flex-col items-end gap-1.5">
                          {ev.amount !== undefined && ev.amount > 0 && (
                            <span
                              className={`text-sm font-black ${
                                ev.actionType === 'bill_deleted' ||
                                ev.actionType === 'expense_added'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              ₹{Math.round(ev.amount).toLocaleString('en-IN')}
                            </span>
                          )}

                          {linkedBill && onViewBill && (
                            <button
                              type="button"
                              onClick={() => onViewBill(linkedBill)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-extrabold flex items-center gap-1 transition active:scale-95"
                            >
                              <Eye className="w-3 h-3" />
                              <span>{lang === 'hi' ? 'बिल देखें' : 'View Bill'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Optional Extra Details / Change Log List */}
                      {ev.details && ev.details.length > 0 && (
                        <div className="bg-slate-50 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-700/70 rounded-xl p-2 space-y-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          {ev.details.map((line, idx) => (
                            <div key={idx} className="flex items-start gap-1.5 break-words">
                              <span className="text-emerald-600 dark:text-emerald-400 font-black">•</span>
                              <span className="break-words">{line}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
