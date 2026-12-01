import React, { useState, useMemo, useEffect } from 'react';
import {
  Bill,
  BillEditChange,
  BillEditLog,
  BillItem,
  PaymentMethod,
  Product,
} from '../../types';
import { calculateItemTotal, formatStock } from '../../utils/stockLogic';
import {
  getLocalDateKey,
  getTodayDateInput,
  isNotTodayDateInput,
  formatShortDisplayDate,
  dateInputToIso,
} from '../../utils/dateUtils';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import { CustomerNameAutocomplete } from '../common/CustomerNameAutocomplete';
import { generateUniqueId } from '../../utils/idGenerator';
import { showToast } from '../common/ToastProvider';
import {
  X,
  Calendar,
  AlertTriangle,
  Plus,
  Trash2,
  Check,
  Search,
  History,
  Phone,
  Edit3,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react';

interface EditBillModalProps {
  bill: Bill | null;
  products: Product[];
  isOpen: boolean;
  onClose: () => void;
  onSaveEditedBill: (updatedBill: Bill) => void;
  lang: 'hi' | 'en';
}

export const EditBillModal: React.FC<EditBillModalProps> = ({
  bill,
  products,
  isOpen,
  onClose,
  onSaveEditedBill,
  lang,
}) => {
  const [hasConfirmedPaymentWarning, setHasConfirmedPaymentWarning] = useState<boolean>(false);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [billDateKey, setBillDateKey] = useState<string>(() => getTodayDateInput());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [items, setItems] = useState<BillItem[]>([]);
  const [discount, setDiscount] = useState<number>(0);
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [showAddProductList, setShowAddProductList] = useState<boolean>(false);

  // Determine if this bill already has any recorded payments or is settled
  const billHasPayments = useMemo(() => {
    if (!bill) return false;
    const paid = bill.paidAmount || 0;
    const hasPaymentRecords = Array.isArray(bill.payments) && bill.payments.length > 0;
    const isPaidNonUdhar = bill.paymentMethod !== 'udhar';
    return paid > 0 || hasPaymentRecords || isPaidNonUdhar || Boolean(bill.isUdharPaid);
  }, [bill]);

  // Sync state when bill opens
  useEffect(() => {
    if (bill && isOpen) {
      setCustomerName(bill.customerName || '');
      setCustomerPhone(bill.customerPhone || '');
      const initialDateKey = getLocalDateKey(bill.createdAt);
      setBillDateKey(initialDateKey !== 'unknown' ? initialDateKey : getTodayDateInput());
      setPaymentMethod(bill.paymentMethod || 'cash');
      setItems(bill.items.map((it) => ({ ...it })));
      setDiscount(bill.discount || 0);
      setProductSearchQuery('');
      setShowAddProductList(false);
      // Require confirmation if bill has payments
      const paid = bill.paidAmount || 0;
      const hasRecs = Array.isArray(bill.payments) && bill.payments.length > 0;
      const isSettled = bill.paymentMethod !== 'udhar' || Boolean(bill.isUdharPaid) || paid > 0 || hasRecs;
      setHasConfirmedPaymentWarning(!isSettled);
    }
  }, [bill, isOpen]);

  // Calculate old deducted pieces per product so we know available stock after reversing old deduction
  const oldDeductedMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!bill || bill.noStockDeduction || bill.isOldPadBill) return map;
    bill.items.forEach((it) => {
      const pcs = it.cartonQty * it.packSize + it.pieceQty + (it.freePieceQty || 0);
      map.set(it.productId, (map.get(it.productId) || 0) + pcs);
    });
    if ((bill.cartSchemeFreeQty || 0) > 0 && bill.cartSchemeFreeProductId) {
      map.set(
        bill.cartSchemeFreeProductId,
        (map.get(bill.cartSchemeFreeProductId) || 0) + (bill.cartSchemeFreeQty || 0)
      );
    }
    return map;
  }, [bill]);

  const subtotal = useMemo(() => {
    return items.reduce((acc, it) => acc + it.totalAmount, 0);
  }, [items]);

  const newTotalAmount = useMemo(() => {
    return Math.max(0, subtotal - (discount || 0));
  }, [subtotal, discount]);

  // Stock validation (reversing old deduction first, then applying new deduction)
  const stockCheck = useMemo(() => {
    if (!bill || bill.noStockDeduction || bill.isOldPadBill) {
      return { isValid: true, errorMsg: null as string | null };
    }
    for (const it of items) {
      const prod = products.find((p) => p.id === it.productId);
      if (!prod) continue;
      const availableAfterReverse = prod.totalPieces + (oldDeductedMap.get(it.productId) || 0);
      const extraSchemeFree =
        (bill.cartSchemeFreeQty || 0) > 0 && bill.cartSchemeFreeProductId === it.productId
          ? bill.cartSchemeFreeQty || 0
          : 0;
      const requiredPieces =
        it.cartonQty * it.packSize + it.pieceQty + (it.freePieceQty || 0) + extraSchemeFree;
      if (requiredPieces > availableAfterReverse) {
        return {
          isValid: false,
          errorMsg:
            lang === 'hi'
              ? `"${it.productName}" का स्टॉक कम है! (उपलब्ध: ${availableAfterReverse} लड़ी / ${formatStock(
                  availableAfterReverse,
                  prod.packSize
                )}, आवश्यक: ${requiredPieces} लड़ी)`
              : `Insufficient stock for "${it.productName}"! (Available after reversing old bill: ${availableAfterReverse} Ladi, Required: ${requiredPieces} Ladi)`,
        };
      }
    }
    return { isValid: true, errorMsg: null as string | null };
  }, [bill, items, products, oldDeductedMap, lang]);

  // Calculate detailed old vs new change list
  const pendingChanges = useMemo((): BillEditChange[] => {
    if (!bill) return [];
    const changes: BillEditChange[] = [];

    const oldName = (bill.customerName || 'Cash Customer').trim();
    const nextName = (customerName || 'Cash Customer').trim();
    if (oldName !== nextName) {
      changes.push({
        field: lang === 'hi' ? 'ग्राहक का नाम (Customer)' : 'Customer Name',
        oldValue: oldName,
        newValue: nextName,
      });
    }

    const oldPhone = (bill.customerPhone || '').trim();
    const nextPhone = (customerPhone || '').trim();
    if (oldPhone !== nextPhone) {
      changes.push({
        field: lang === 'hi' ? 'फ़ोन नंबर (Phone)' : 'Phone Number',
        oldValue: oldPhone || '-',
        newValue: nextPhone || '-',
      });
    }

    const oldDateKey = getLocalDateKey(bill.createdAt);
    if (oldDateKey !== billDateKey) {
      changes.push({
        field: lang === 'hi' ? 'बिल तारीख (Bill Date)' : 'Bill Date',
        oldValue: formatShortDisplayDate(oldDateKey),
        newValue: formatShortDisplayDate(billDateKey),
      });
    }

    if (bill.paymentMethod !== paymentMethod) {
      changes.push({
        field: lang === 'hi' ? 'भुगतान माध्यम (Mode)' : 'Payment Mode',
        oldValue: bill.paymentMethod.toUpperCase(),
        newValue: paymentMethod.toUpperCase(),
      });
    }

    // Compare items
    const formatItemSummary = (it: BillItem) => {
      const parts: string[] = [];
      if (it.cartonQty > 0) parts.push(`${it.cartonQty} Box @₹${it.cartonPrice}`);
      if (it.pieceQty > 0) parts.push(`${it.pieceQty} Ladi @₹${it.piecePrice}`);
      if ((it.freePieceQty || 0) > 0) parts.push(`+${it.freePieceQty} Free`);
      return `${parts.join(' + ') || '0 Qty'} = ₹${it.totalAmount}`;
    };

    const oldItemMap = new Map<string, BillItem>();
    bill.items.forEach((it) => oldItemMap.set(it.productId, it));

    const newItemMap = new Map<string, BillItem>();
    items.forEach((it) => newItemMap.set(it.productId, it));

    // Modified or removed items
    bill.items.forEach((oldIt) => {
      const newIt = newItemMap.get(oldIt.productId);
      if (!newIt) {
        changes.push({
          field: `${oldIt.productName} (${lang === 'hi' ? 'हटाया गया' : 'Removed'})`,
          oldValue: formatItemSummary(oldIt),
          newValue: lang === 'hi' ? 'हटा दिया गया (Removed)' : 'Removed',
        });
      } else if (
        oldIt.cartonQty !== newIt.cartonQty ||
        oldIt.pieceQty !== newIt.pieceQty ||
        oldIt.cartonPrice !== newIt.cartonPrice ||
        oldIt.piecePrice !== newIt.piecePrice ||
        (oldIt.freePieceQty || 0) !== (newIt.freePieceQty || 0) ||
        oldIt.totalAmount !== newIt.totalAmount
      ) {
        changes.push({
          field: oldIt.productName,
          oldValue: formatItemSummary(oldIt),
          newValue: formatItemSummary(newIt),
        });
      }
    });

    // Newly added items
    items.forEach((newIt) => {
      if (!oldItemMap.has(newIt.productId)) {
        changes.push({
          field: `${newIt.productName} (${lang === 'hi' ? 'नया जोड़ा' : 'Added'})`,
          oldValue: '-',
          newValue: formatItemSummary(newIt),
        });
      }
    });

    if ((bill.discount || 0) !== (discount || 0)) {
      changes.push({
        field: lang === 'hi' ? 'छूट (Discount)' : 'Discount',
        oldValue: `₹${bill.discount || 0}`,
        newValue: `₹${discount || 0}`,
      });
    }

    if (bill.totalAmount !== newTotalAmount) {
      changes.push({
        field: lang === 'hi' ? 'कुल बिल (Total Amount)' : 'Total Bill Amount',
        oldValue: `₹${bill.totalAmount.toLocaleString('en-IN')}`,
        newValue: `₹${newTotalAmount.toLocaleString('en-IN')}`,
      });
    }

    return changes;
  }, [bill, customerName, customerPhone, billDateKey, paymentMethod, items, discount, newTotalAmount, lang]);

  // Filtered products to add
  const filteredProductsToAdd = useMemo(() => {
    return products.filter((p) => {
      if (!productSearchQuery.trim()) return true;
      return matchesSpaceInsensitive(productSearchQuery, p.name, p.hindiName, p.category);
    });
  }, [products, productSearchQuery]);

  if (!isOpen || !bill) return null;

  const updateItemField = (
    productId: string,
    field: 'cartonQty' | 'pieceQty' | 'cartonPrice' | 'piecePrice',
    rawVal: string
  ) => {
    const numVal = Math.max(0, field.includes('Price') ? parseFloat(rawVal) || 0 : parseInt(rawVal) || 0);
    setItems((prev) =>
      prev.map((it) => {
        if (it.productId !== productId) return it;
        const nextCartonQty = field === 'cartonQty' ? numVal : it.cartonQty;
        const nextPieceQty = field === 'pieceQty' ? numVal : it.pieceQty;
        const nextCartonPrice = field === 'cartonPrice' ? numVal : it.cartonPrice;
        const nextPiecePrice = field === 'piecePrice' ? numVal : it.piecePrice;
        const nextTotalPieces =
          nextCartonQty * it.packSize + nextPieceQty + (it.freePieceQty || 0);
        const nextTotalAmount = calculateItemTotal(
          nextCartonQty,
          nextPieceQty,
          nextCartonPrice,
          nextPiecePrice
        );
        return {
          ...it,
          cartonQty: nextCartonQty,
          pieceQty: nextPieceQty,
          cartonPrice: nextCartonPrice,
          piecePrice: nextPiecePrice,
          totalPieces: nextTotalPieces,
          totalAmount: nextTotalAmount,
        };
      })
    );
  };

  const handleRemoveItem = (productId: string) => {
    setItems((prev) => prev.filter((it) => it.productId !== productId));
  };

  const handleAddProductToBill = (prod: Product) => {
    setItems((prev) => {
      const existing = prev.find((it) => it.productId === prod.id);
      if (existing) {
        const nextPieceQty = existing.pieceQty + 1;
        return prev.map((it) =>
          it.productId === prod.id
            ? {
                ...it,
                pieceQty: nextPieceQty,
                totalPieces: it.cartonQty * it.packSize + nextPieceQty + (it.freePieceQty || 0),
                totalAmount: calculateItemTotal(
                  it.cartonQty,
                  nextPieceQty,
                  it.cartonPrice,
                  it.piecePrice
                ),
              }
            : it
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          packSize: prod.packSize,
          cartonQty: 0,
          pieceQty: 1,
          totalPieces: 1,
          cartonPrice: prod.salePriceCarton,
          piecePrice: prod.salePricePiece,
          totalAmount: calculateItemTotal(0, 1, prod.salePriceCarton, prod.salePricePiece),
        },
      ];
    });
    setShowAddProductList(false);
    setProductSearchQuery('');
  };

  // Recalculate Udhar & Payment status preview
  const existingPartPaymentsSum = (bill.payments || []).reduce((s, p) => s + (p.amount || 0), 0);
  const effectivePaidForUdhar =
    bill.paymentMethod === 'udhar'
      ? bill.payments && bill.payments.length > 0
        ? existingPartPaymentsSum
        : bill.paidAmount || 0
      : existingPartPaymentsSum;
  const recalculatedUdharDue =
    paymentMethod === 'udhar' ? Math.max(0, newTotalAmount - effectivePaidForUdhar) : 0;

  const handleSave = () => {
    if (items.length === 0) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'कम से कम 1 आइटम रखें' : 'At Least 1 Item Required',
        message:
          lang === 'hi'
            ? 'बिल में कम से कम 1 आइटम होना ज़रूरी है।'
            : 'A bill must contain at least 1 item.',
      });
      return;
    }

    const zeroQty = items.find((it) => it.cartonQty <= 0 && it.pieceQty <= 0);
    if (zeroQty) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'मात्रा 0 नहीं हो सकती' : 'Quantity Cannot Be 0',
        message:
          lang === 'hi'
            ? `"${zeroQty.productName}" की बॉक्स या लड़ी संख्या भरें या आइटम हटाएं।`
            : `Please enter a Box or Ladi quantity for "${zeroQty.productName}".`,
      });
      return;
    }

    if (paymentMethod === 'udhar' && !customerName.trim()) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'उधार बिल के लिए ग्राहक का नाम लिखें' : 'Customer Name Required for Udhar',
        message:
          lang === 'hi'
            ? 'उधार खाते का हिसाब रखने के लिए ग्राहक का नाम ज़रूरी है।'
            : 'Customer name is required for an Udhar bill.',
      });
      return;
    }

    if (!stockCheck.isValid) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'गोदाम में स्टॉक कम है' : 'Insufficient Stock',
        message: stockCheck.errorMsg || 'Not enough stock',
      });
      return;
    }

    if (pendingChanges.length === 0) {
      onClose();
      return;
    }

    const nowIso = new Date().toISOString();
    const updatedCreatedAt = dateInputToIso(billDateKey, bill.createdAt);
    const finalCustName = customerName.trim() || 'Cash Customer';
    const finalCustPhone = customerPhone.trim();

    // Recalculate Udhar & Payments cleanly
    let nextPaidAmount = 0;
    let nextIsUdharPaid = true;
    let nextPayments = bill.payments ? bill.payments.map((p) => ({ ...p, customerName: finalCustName, customerPhone: finalCustPhone || p.customerPhone })) : undefined;

    if (paymentMethod === 'udhar') {
      const recordedPaymentsTotal = nextPayments && nextPayments.length > 0
        ? nextPayments.reduce((s, p) => s + (p.amount || 0), 0)
        : bill.paymentMethod === 'udhar'
        ? bill.paidAmount || 0
        : 0;
      nextPaidAmount = recordedPaymentsTotal;
      nextIsUdharPaid = newTotalAmount > 0 && nextPaidAmount >= newTotalAmount;
    } else {
      nextPaidAmount = newTotalAmount;
      nextIsUdharPaid = true;
      if (nextPayments && nextPayments.length === 1) {
        nextPayments = [
          {
            ...nextPayments[0],
            amount: newTotalAmount,
            paymentMethod: paymentMethod === 'upi' ? 'upi' : 'cash',
          },
        ];
      }
    }

    const newEditLog: BillEditLog = {
      id: generateUniqueId('edit-log'),
      editedAt: nowIso,
      changes: pendingChanges,
    };

    const updatedBill: Bill = {
      ...bill,
      customerName: finalCustName,
      customerPhone: finalCustPhone,
      items: items.map((it) => ({ ...it })),
      subtotal,
      discount: discount || 0,
      totalAmount: newTotalAmount,
      paymentMethod,
      paidAmount: nextPaidAmount,
      isUdharPaid: nextIsUdharPaid,
      payments: nextPayments,
      createdAt: updatedCreatedAt,
      updatedAt: nowIso,
      isEdited: true,
      lastEditedAt: nowIso,
      editHistory: [newEditLog, ...(bill.editHistory || [])],
    };

    onSaveEditedBill(updatedBill);
    onClose();
  };

  const dateIsNotToday = isNotTodayDateInput(billDateKey);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-lg h-full sm:h-auto sm:max-h-[92vh] bg-white dark:bg-slate-900 sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-700 via-indigo-600 to-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Edit3 className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="font-black text-sm">
                  {lang === 'hi' ? `बिल एडिट करें (#${bill.billNumber})` : `Edit Bill (#${bill.billNumber})`}
                </h3>
                {bill.isEdited && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                    Edited
                  </span>
                )}
              </div>
              <p className="text-[10px] text-indigo-100 font-semibold">
                {lang === 'hi'
                  ? 'स्टॉक और उधार खाता अपने-आप एडजस्ट हो जाएगा'
                  : 'Stock & Udhar ledger balance will auto-adjust'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* STEP 1: Payment Warning Confirmation Gate if bill has payments */}
        {billHasPayments && !hasConfirmedPaymentWarning ? (
          <div className="p-5 flex-1 flex flex-col justify-center space-y-4">
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-400 dark:border-amber-700 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-black text-sm text-amber-950 dark:text-amber-200">
                    This bill has payments, editing may affect ledger
                  </h4>
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-300 leading-relaxed">
                    {lang === 'hi'
                      ? `इस बिल (#${bill.billNumber}) में ₹${(
                          bill.paidAmount || bill.totalAmount
                        ).toLocaleString('en-IN')} का पेमेंट दर्ज है। बिल एडिट करने से ग्राहक का खाता/लेजर और स्टॉक बदल जाएगा। क्या आप आगे बढ़ना चाहते हैं?`
                      : `Bill #${bill.billNumber} has ₹${(
                          bill.paidAmount || bill.totalAmount
                        ).toLocaleString('en-IN')} in recorded payment(s). Editing this bill will recalculate the customer's ledger balance and auto-adjust stock. Do you want to continue?`}
                  </p>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-[11px] space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">
                    {lang === 'hi' ? 'ग्राहक:' : 'Customer:'}
                  </span>
                  <span className="font-black text-slate-900 dark:text-white">
                    {bill.customerName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-bold">
                    {lang === 'hi' ? 'कुल बिल / जमा पेमेंट:' : 'Bill Total / Paid:'}
                  </span>
                  <span className="font-black text-emerald-700 dark:text-emerald-400">
                    ₹{bill.totalAmount.toLocaleString('en-IN')} (Paid: ₹
                    {(bill.paidAmount || (bill.paymentMethod !== 'udhar' ? bill.totalAmount : 0)).toLocaleString(
                      'en-IN'
                    )})
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setHasConfirmedPaymentWarning(true)}
                className="flex-1 py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shadow-md active:scale-98 transition flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>
                  {lang === 'hi'
                    ? 'हाँ, मैं समझता हूँ — बिल एडिट करें'
                    : 'Yes, Confirm & Edit Bill'}
                </span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 transition"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Scrollable Edit Form */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs">
              {/* Persistent subtle ledger warning banner if bill had payments */}
              {billHasPayments && (
                <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-center gap-2 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    This bill has payments, editing may affect ledger (Paid: ₹
                    {(bill.paidAmount || (bill.paymentMethod !== 'udhar' ? bill.totalAmount : 0)).toLocaleString(
                      'en-IN'
                    )})
                  </span>
                </div>
              )}

              {/* 1. BILL DATE PICKER AT TOP */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>{lang === 'hi' ? 'बिल की तारीख (Bill Date):' : 'Bill Date:'}</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={billDateKey}
                      onChange={(e) => setBillDateKey(e.target.value || getTodayDateInput())}
                      className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1 text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                    {dateIsNotToday && (
                      <button
                        type="button"
                        onClick={() => setBillDateKey(getTodayDateInput())}
                        className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-black border border-indigo-200 dark:border-indigo-800"
                      >
                        {lang === 'hi' ? 'आज (Today)' : 'Today'}
                      </button>
                    )}
                  </div>
                </div>

                {dateIsNotToday && (
                  <div className="px-2.5 py-1 rounded-lg bg-amber-100/90 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-black flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                    <span>
                      Bill Date: {formatShortDisplayDate(billDateKey)} (Not Today)
                    </span>
                  </div>
                )}
              </div>

              {/* 2. CUSTOMER NAME, PHONE & PAYMENT MODE */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <CustomerNameAutocomplete
                    value={customerName}
                    onChange={(val) => setCustomerName(val)}
                    onSelectCustomer={(cust) => {
                      setCustomerName(cust.name);
                      if (cust.phone) setCustomerPhone(cust.phone);
                    }}
                    bills={[]}
                    placeholder={
                      lang === 'hi' ? 'ग्राहक का नाम (Customer Name)' : 'Customer Name'
                    }
                    inputClassName="w-full pl-8 pr-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    lang={lang}
                  />
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder={lang === 'hi' ? 'फ़ोन नंबर (वैकल्पिक)' : 'Phone (Optional)'}
                      className="w-full pl-8 pr-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Payment Method Selector */}
                <div className="grid grid-cols-3 gap-1.5">
                  {(['cash', 'upi', 'udhar'] as PaymentMethod[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPaymentMethod(mode)}
                      className={`py-1.5 px-2 rounded-xl font-black text-[11px] border transition ${
                        paymentMethod === mode
                          ? mode === 'udhar'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : mode === 'upi'
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {mode === 'cash'
                        ? lang === 'hi'
                          ? 'नकद (Cash)'
                          : 'Cash'
                        : mode === 'upi'
                        ? 'UPI / QR'
                        : lang === 'hi'
                        ? 'उधार (Udhar)'
                        : 'Udhar'}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. ITEMS, QUANTITIES & PRICES */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-black text-xs text-slate-800 dark:text-slate-100">
                    {lang === 'hi'
                      ? `बिल के आइटम (${items.length}):`
                      : `Bill Items (${items.length}):`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAddProductList(!showAddProductList)}
                    className="px-2.5 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-[11px] flex items-center gap-1 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'नया आइटम जोड़ें' : 'Add Item'}</span>
                  </button>
                </div>

                {/* Add Product Drawer inside Edit Modal */}
                {showAddProductList && (
                  <div className="p-2.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        autoFocus
                        value={productSearchQuery}
                        onChange={(e) => setProductSearchQuery(e.target.value)}
                        placeholder={
                          lang === 'hi'
                            ? 'जोड़ने के लिए सामान खोजें...'
                            : 'Search product to add...'
                        }
                        className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                      />
                    </div>
                    <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                      {filteredProductsToAdd.map((prod) => (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => handleAddProductToBill(prod)}
                          className="w-full p-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-left transition"
                        >
                          <div className="min-w-0">
                            <div className="font-extrabold text-xs text-slate-900 dark:text-white truncate">
                              {prod.name}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              ₹{prod.salePricePiece}/Ladi • ₹{prod.salePriceCarton}/Box (Stock:{' '}
                              {prod.totalPieces}L)
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-600 text-white font-black text-[10px] shrink-0">
                            + Add
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Editable Items Cards */}
                <div className="space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.productId}
                      className="p-2.5 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-2xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-black text-xs text-slate-900 dark:text-white truncate">
                            {item.productName}
                          </h4>
                          <span className="text-[10px] text-slate-400 font-semibold">
                            1 Box = {item.packSize} Ladi • कुल:{' '}
                            {item.cartonQty * item.packSize + item.pieceQty} Ladi
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-black text-xs text-emerald-700 dark:text-emerald-400">
                            ₹{item.totalAmount.toLocaleString('en-IN')}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.productId)}
                            className="p-1 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition"
                            title={lang === 'hi' ? 'आइटम हटाएं' : 'Remove item'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5">
                        <div>
                          <label className="text-[9.5px] font-bold text-slate-500 block mb-0.5">
                            {lang === 'hi' ? 'बॉक्स (Box Qty)' : 'Box Qty'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={item.cartonQty === 0 ? '' : item.cartonQty}
                            placeholder="0"
                            onChange={(e) =>
                              updateItemField(item.productId, 'cartonQty', e.target.value)
                            }
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-black text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[9.5px] font-bold text-slate-500 block mb-0.5">
                            {lang === 'hi' ? 'लड़ी (Ladi Qty)' : 'Ladi Qty'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={item.pieceQty === 0 ? '' : item.pieceQty}
                            placeholder="0"
                            onChange={(e) =>
                              updateItemField(item.productId, 'pieceQty', e.target.value)
                            }
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-black text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[9.5px] font-bold text-slate-500 block mb-0.5">
                            {lang === 'hi' ? 'बॉक्स रेट ₹' : 'Box Price ₹'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.cartonPrice}
                            onChange={(e) =>
                              updateItemField(item.productId, 'cartonPrice', e.target.value)
                            }
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-black text-indigo-700 dark:text-indigo-300"
                          />
                        </div>
                        <div>
                          <label className="text-[9.5px] font-bold text-slate-500 block mb-0.5">
                            {lang === 'hi' ? 'लड़ी रेट ₹' : 'Ladi Price ₹'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.piecePrice}
                            onChange={(e) =>
                              updateItemField(item.productId, 'piecePrice', e.target.value)
                            }
                            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-black text-indigo-700 dark:text-indigo-300"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4. DISCOUNT & RECALCULATED UDHAR SUMMARY */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600 dark:text-slate-300">
                    {lang === 'hi' ? 'उप-योग (Subtotal):' : 'Subtotal:'}
                  </span>
                  <span className="font-black text-slate-900 dark:text-white">
                    ₹{subtotal.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-600 dark:text-slate-300">
                    {lang === 'hi' ? 'छूट (Discount ₹):' : 'Discount (₹):'}
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={discount === 0 ? '' : discount}
                    placeholder="0"
                    onChange={(e) => setDiscount(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-24 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-black text-right text-slate-900 dark:text-white"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span className="font-black text-slate-900 dark:text-white">
                    {lang === 'hi' ? 'नया कुल बिल (New Total):' : 'New Bill Total:'}
                  </span>
                  <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                    ₹{newTotalAmount.toLocaleString('en-IN')}
                  </span>
                </div>

                {paymentMethod === 'udhar' && (
                  <div className="pt-1.5 border-t border-dashed border-rose-200 dark:border-rose-800/60 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-rose-700 dark:text-rose-300">
                      {lang === 'hi'
                        ? `री-कैलकुलेटेड उधार बकाया (पहले जमा: ₹${effectivePaidForUdhar}):`
                        : `Recalculated Udhar Balance (Already Paid: ₹${effectivePaidForUdhar}):`}
                    </span>
                    <span className="font-black text-rose-600 dark:text-rose-400">
                      ₹{recalculatedUdharDue.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
              </div>

              {/* Stock validation error if any */}
              {!stockCheck.isValid && stockCheck.errorMsg && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-200 font-bold text-[11px]">
                  {stockCheck.errorMsg}
                </div>
              )}

              {/* 5. LIVE PREVIEW OF CHANGES TO BE LOGGED */}
              {pendingChanges.length > 0 && (
                <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-1.5">
                  <div className="font-black text-[11px] text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-indigo-600" />
                    <span>
                      {lang === 'hi'
                        ? `बदलाव जो एडिट लॉग में सेव होंगे (${pendingChanges.length}):`
                        : `Changes to be recorded in Edit Log (${pendingChanges.length}):`}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {pendingChanges.map((ch, idx) => (
                      <div
                        key={idx}
                        className="text-[10px] bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-indigo-100 dark:border-indigo-900/60 flex flex-wrap items-center justify-between gap-1"
                      >
                        <span className="font-extrabold text-slate-700 dark:text-slate-200">
                          {ch.field}:
                        </span>
                        <div className="flex items-center gap-1 font-bold">
                          <span className="text-rose-600 line-through">{ch.oldValue}</span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                          <span className="text-emerald-700 dark:text-emerald-400 font-black">
                            {ch.newValue}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 6. PREVIOUS EDIT LOG HISTORY (if bill was edited before) */}
              {bill.editHistory && bill.editHistory.length > 0 && (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="font-black text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      {lang === 'hi'
                        ? `पुरानी एडिट हिस्ट्री (${bill.editHistory.length}):`
                        : `Previous Edit Log (${bill.editHistory.length}):`}
                    </span>
                  </div>
                  <div className="space-y-2 max-h-36 overflow-y-auto">
                    {bill.editHistory.map((log) => (
                      <div
                        key={log.id}
                        className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] space-y-1"
                      >
                        <div className="font-black text-amber-700 dark:text-amber-400">
                          Edited:{' '}
                          {new Date(log.editedAt).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                        {log.changes.map((c, i) => (
                          <div key={i} className="flex items-center justify-between gap-1 text-slate-600 dark:text-slate-300">
                            <span className="font-bold">{c.field}:</span>
                            <span>
                              <span className="text-rose-500 line-through">{c.oldValue}</span> ➔{' '}
                              <strong className="text-emerald-600 dark:text-emerald-400">
                                {c.newValue}
                              </strong>
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Save / Cancel */}
            <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!stockCheck.isValid || items.length === 0}
                onClick={handleSave}
                className={`flex-1 py-3 rounded-xl font-black text-xs shadow-md flex items-center justify-center gap-1.5 transition active:scale-98 ${
                  stockCheck.isValid && items.length > 0
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                    : 'bg-slate-300 dark:bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Check className="w-4 h-4" />
                <span>
                  {lang === 'hi'
                    ? `बदलाव सेव करें व स्टॉक एडजस्ट करें (₹${newTotalAmount.toLocaleString('en-IN')})`
                    : `Save Edited Bill & Auto-Adjust Stock (₹${newTotalAmount.toLocaleString('en-IN')})`}
                </span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="py-3 px-4 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs"
              >
                {lang === 'hi' ? 'रद्द' : 'Cancel'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
