import React, { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Bill, BillItem, PaymentMethod, Product, ShopSettings } from '../../types';
import { calculateItemTotal, decomposePieces, formatStock } from '../../utils/stockLogic';
import { generateUniqueId } from '../../utils/idGenerator';
import { showToast } from '../common/ToastProvider';
import confetti from 'canvas-confetti';
import {
  Search,
  Plus,
  Trash2,
  AlertCircle,
  Package,
  Sparkles,
  Phone,
  User,
  CreditCard,
  Banknote,
  Smartphone,
  ShoppingCart,
  X,
  ChevronRight,
  BookOpen,
  ShieldCheck,
  Calendar,
  FileText,
} from 'lucide-react';

interface BillingScreenProps {
  products: Product[];
  settings: ShopSettings;
  lang: 'hi' | 'en';
  onSaveBill: (bill: Bill) => void;
  onOpenSuccessModal: (bill: Bill) => void;
  isBarsHidden?: boolean;
}

export const BillingScreen: React.FC<BillingScreenProps> = ({
  products,
  lang,
  onSaveBill,
  onOpenSuccessModal,
  isBarsHidden = false,
}) => {
  // Billing Mode: normal sale bill vs old pad udhar bill (no stock deduction)
  const [isOldPadBill, setIsOldPadBill] = useState<boolean>(false);

  // Search & Cart state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [cart, setCart] = useState<BillItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Customer & Payment state
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [discount, setDiscount] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Old Pad Udhar specific fields
  const [customPadBillNo, setCustomPadBillNo] = useState<string>('');
  const [padBillDate, setPadBillDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  });
  const [directPadTotal, setDirectPadTotal] = useState<string>('');
  const [alreadyPaidOnPad, setAlreadyPaidOnPad] = useState<string>('');
  const [alreadyPaidMethod, setAlreadyPaidMethod] = useState<'cash' | 'upi'>('cash');
  const [padNotes, setPadNotes] = useState<string>('');

  // Auto-generate Bill Number based on timestamp / random sequence
  const [billSeq, setBillSeq] = useState(() => Math.floor(1000 + Math.random() * 9000));
  const currentBillNumber = useMemo(() => {
    if (isOldPadBill) {
      return customPadBillNo.trim() || `PAD-${new Date().getFullYear()}-${billSeq}`;
    }
    return `INV-${new Date().getFullYear()}-${billSeq}`;
  }, [isOldPadBill, customPadBillNo, billSeq]);

  // Switch between Normal Bill and Old Pad Udhar Bill mode
  const handleToggleOldPadMode = (enablePadMode: boolean) => {
    setIsOldPadBill(enablePadMode);
    if (enablePadMode) {
      setPaymentMethod('udhar');
    }
    setErrorMessage(null);
  };

  // Filter products for quick search
  const filteredProducts = useMemo(() => {
    let list = products;
    if (selectedCategory !== 'all') {
      list = list.filter((p) => p.category === selectedCategory);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.hindiName && p.hindiName.toLowerCase().includes(q)) ||
          (p.barcode && p.barcode.includes(q))
      );
    }
    return list;
  }, [products, searchQuery, selectedCategory]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  // Add product to cart and automatically blank the search bar so user can search next item easily
  const handleAddToCart = (product: Product) => {
    const existingIndex = cart.findIndex((item) => item.productId === product.id);
    if (existingIndex > -1) {
      const updated = [...cart];
      const item = updated[existingIndex];
      const newPieceQty = item.pieceQty + 1;
      const newTotalPieces = item.cartonQty * item.packSize + newPieceQty;
      const totalAmount = calculateItemTotal(
        item.cartonQty,
        newPieceQty,
        item.cartonPrice,
        item.piecePrice
      );
      updated[existingIndex] = {
        ...item,
        pieceQty: newPieceQty,
        totalPieces: newTotalPieces,
        totalAmount,
      };
      setCart(updated);
      showToast({
        type: 'info',
        title: lang === 'hi' ? 'कार्ट में मात्रा बढ़ाई गई' : 'Updated Qty in Cart',
        message: `${product.name} (${item.cartonQty > 0 ? `${item.cartonQty} Box + ` : ''}${newPieceQty} Ladi)`,
        duration: 1500,
      });
    } else {
      const cartonQty = 0;
      const pieceQty = 1;
      const totalPieces = cartonQty * product.packSize + pieceQty;
      const totalAmount = calculateItemTotal(
        cartonQty,
        pieceQty,
        product.salePriceCarton,
        product.salePricePiece
      );

      setCart([
        ...cart,
        {
          productId: product.id,
          productName: product.name,
          packSize: product.packSize,
          cartonQty,
          pieceQty,
          totalPieces,
          cartonPrice: product.salePriceCarton,
          piecePrice: product.salePricePiece,
          totalAmount,
        },
      ]);
      showToast({
        type: 'info',
        title: lang === 'hi' ? 'बिल कार्ट में जोड़ा गया' : 'Added to Bill Cart',
        message: product.name,
        duration: 1600,
      });
    }

    // Automatically blank out the search query so user doesn't have to clear it manually
    if (searchQuery !== '') {
      setSearchQuery('');
    }
    setErrorMessage(null);
  };

  // Update Carton / Piece quantity for an item in cart
  const handleUpdateItemQty = (
    productId: string,
    cartonQty: number,
    pieceQty: number
  ) => {
    const updated = cart.map((item) => {
      if (item.productId === productId) {
        const safeCarton = Math.max(0, cartonQty);
        const safePiece = Math.max(0, pieceQty);
        const totalPieces = safeCarton * item.packSize + safePiece;
        const totalAmount = calculateItemTotal(
          safeCarton,
          safePiece,
          item.cartonPrice,
          item.piecePrice
        );
        return {
          ...item,
          cartonQty: safeCarton,
          pieceQty: safePiece,
          totalPieces,
          totalAmount,
        };
      }
      return item;
    });
    setCart(updated);
    setErrorMessage(null);
  };

  const handleRemoveFromCart = (productId: string) => {
    const removed = cart.find((item) => item.productId === productId);
    const nextCart = cart.filter((item) => item.productId !== productId);
    setCart(nextCart);
    if (removed) {
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'कार्ट से आइटम हटाया गया' : 'Removed from Cart',
        message: removed.productName,
        duration: 1600,
      });
    }
  };

  // Validation: Check if any item exceeds available pieces in stock (Bypassed for Old Pad Bills!)
  const stockValidation = useMemo(() => {
    if (isOldPadBill) {
      return { isValid: true };
    }
    for (const item of cart) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) continue;
      const requiredPieces = item.cartonQty * item.packSize + item.pieceQty;
      if (requiredPieces > product.totalPieces) {
        const availableFormatted = formatStock(product.totalPieces, product.packSize, lang);
        return {
          isValid: false,
          failedItem: item.productName,
          requiredPieces,
          availablePieces: product.totalPieces,
          availableFormatted,
        };
      }
    }
    return { isValid: true };
  }, [cart, products, lang, isOldPadBill]);

  // Calculations
  const subtotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.totalAmount, 0);
  }, [cart]);

  const grandTotal = useMemo(() => {
    return Math.max(0, Math.round(subtotal - (discount || 0)));
  }, [subtotal, discount]);

  // Effective Pad Bill Total (either from cart items if cart has items, or from directPadTotal input)
  const effectivePadTotal = useMemo(() => {
    if (cart.length > 0) return grandTotal;
    return Math.max(0, Math.round(parseFloat(directPadTotal) || 0));
  }, [cart.length, grandTotal, directPadTotal]);

  const parsedAlreadyPaid = useMemo(() => {
    return Math.max(0, Math.round(parseFloat(alreadyPaidOnPad) || 0));
  }, [alreadyPaidOnPad]);

  const remainingPadDue = useMemo(() => {
    return Math.max(0, effectivePadTotal - parsedAlreadyPaid);
  }, [effectivePadTotal, parsedAlreadyPaid]);

  const totalCartBoxes = useMemo(
    () => cart.reduce((acc, item) => acc + item.cartonQty, 0),
    [cart]
  );
  const totalCartLooseLadi = useMemo(
    () => cart.reduce((acc, item) => acc + item.pieceQty, 0),
    [cart]
  );

  // Submit and Save Bill (Works for both Normal Bills & Old Pad Udhar Bills)
  const handleSubmitBill = () => {
    // Special flow if Old Pad Udhar Mode is active
    if (isOldPadBill) {
      if (!customerName.trim()) {
        const msg =
          lang === 'hi'
            ? 'उधार खाते के लिए ग्राहक का नाम लिखना ज़रूरी है!'
            : 'Customer name is required for an Old Pad Udhar bill!';
        setErrorMessage(msg);
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'ग्राहक का नाम लिखें' : 'Customer Name Required',
          message: msg,
        });
        return;
      }

      if (cart.length > 0) {
        const zeroQtyItem = cart.find((it) => it.cartonQty <= 0 && it.pieceQty <= 0);
        if (zeroQtyItem) {
          const msg =
            lang === 'hi'
              ? `"${zeroQtyItem.productName}" की मात्रा 0 है! कृपया बॉक्स या लड़ी संख्या भरें।`
              : `"${zeroQtyItem.productName}" has 0 quantity! Please enter Box or Ladi quantity.`;
          setErrorMessage(msg);
          showToast({
            type: 'error',
            title: lang === 'hi' ? 'मात्रा (Quantity) गलत है' : 'Invalid Item Quantity',
            message: msg,
          });
          return;
        }
      } else if (effectivePadTotal <= 0) {
        const msg =
          lang === 'hi'
            ? 'कृपया पैड बिल की कुल राशि (₹) दर्ज करें या नीचे लिस्ट से सामान चुनें।'
            : 'Please enter the total Pad Bill amount (₹) or select products from the list below.';
        setErrorMessage(msg);
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'बिल राशि खाली है' : 'Bill Amount Required',
          message: msg,
        });
        return;
      }

      if (parsedAlreadyPaid > effectivePadTotal) {
        const msg =
          lang === 'hi'
            ? `पहले से जमा राशि (₹${parsedAlreadyPaid}) कुल बिल (₹${effectivePadTotal}) से ज़्यादा नहीं हो सकती!`
            : `Already paid amount (₹${parsedAlreadyPaid}) cannot exceed total bill (₹${effectivePadTotal})!`;
        setErrorMessage(msg);
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'जमा राशि गलत है' : 'Invalid Paid Amount',
          message: msg,
        });
        return;
      }

      // Build items: either selected cart items OR a synthetic Pad Bill summary item
      const finalItems: BillItem[] =
        cart.length > 0
          ? [...cart]
          : [
              {
                productId: 'old-pad-bill-item',
                productName:
                  padNotes.trim() ||
                  (lang === 'hi'
                    ? 'पुराना पैड उधार बिल (Old Pad Bill)'
                    : 'Old Pad Udhar Bill Items'),
                packSize: 1,
                cartonQty: 0,
                pieceQty: 1,
                totalPieces: 1,
                cartonPrice: effectivePadTotal,
                piecePrice: effectivePadTotal,
                totalAmount: effectivePadTotal,
              },
            ];

      // Construct createdAt from chosen padBillDate (or current ISO if today)
      let createdIso = new Date().toISOString();
      if (padBillDate) {
        const todayKey = `${new Date().getFullYear()}-${String(
          new Date().getMonth() + 1
        ).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
        if (padBillDate !== todayKey) {
          const parsedDate = new Date(`${padBillDate}T12:00:00`);
          if (!isNaN(parsedDate.getTime())) {
            createdIso = parsedDate.toISOString();
          }
        }
      }

      const billId = generateUniqueId('bill');
      const initialPayments =
        parsedAlreadyPaid > 0
          ? [
              {
                id: generateUniqueId('pay'),
                billId,
                billNumber: currentBillNumber,
                customerName: customerName.trim(),
                customerPhone: customerPhone.trim() || undefined,
                amount: parsedAlreadyPaid,
                paymentMethod: alreadyPaidMethod,
                notes:
                  lang === 'hi'
                    ? 'पैड में पहले से जमा (Already Paid on Pad)'
                    : 'Already Paid on Old Pad',
                date: createdIso,
                createdAt: createdIso,
              },
            ]
          : [];

      const newPadBill: Bill = {
        id: billId,
        billNumber: currentBillNumber,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        items: finalItems,
        subtotal: cart.length > 0 ? subtotal : effectivePadTotal,
        discount: cart.length > 0 ? discount || 0 : 0,
        totalAmount: effectivePadTotal,
        paidAmount: parsedAlreadyPaid,
        payments: initialPayments,
        paymentMethod: 'udhar',
        isUdharPaid: parsedAlreadyPaid >= effectivePadTotal,
        isOldPadBill: true,
        noStockDeduction: true,
        padNotes: padNotes.trim() || undefined,
        createdAt: createdIso,
      };

      onSaveBill(newPadBill);

      try {
        confetti({
          particleCount: 45,
          spread: 55,
          origin: { y: 0.8 },
        });
      } catch {
        // ignore
      }

      // Reset form
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setDiscount(0);
      setCustomPadBillNo('');
      setDirectPadTotal('');
      setAlreadyPaidOnPad('');
      setPadNotes('');
      setErrorMessage(null);
      setIsCartOpen(false);
      setBillSeq(Math.floor(1000 + Math.random() * 9000));

      onOpenSuccessModal(newPadBill);
      return;
    }

    // Normal Sale Bill flow
    if (cart.length === 0) {
      const msg =
        lang === 'hi'
          ? 'कार्ट खाली है! कृपया बिल में सामान जोड़ें।'
          : 'Cart is empty! Please add products to the bill.';
      setErrorMessage(msg);
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'बिल नहीं बन सकता' : 'Cannot Create Bill',
        message: msg,
      });
      return;
    }

    const zeroQtyItem = cart.find((it) => it.cartonQty <= 0 && it.pieceQty <= 0);
    if (zeroQtyItem) {
      const msg =
        lang === 'hi'
          ? `"${zeroQtyItem.productName}" की मात्रा 0 है! कृपया बॉक्स या लड़ी संख्या भरें।`
          : `"${zeroQtyItem.productName}" has 0 quantity! Please enter Box or Ladi quantity.`;
      setErrorMessage(msg);
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'मात्रा (Quantity) गलत है' : 'Invalid Item Quantity',
        message: msg,
      });
      return;
    }

    if (!stockValidation.isValid) {
      const msg =
        lang === 'hi'
          ? `स्टॉक कम है! "${stockValidation.failedItem}" के केवल ${stockValidation.availablePieces} लड़ी (${stockValidation.availableFormatted}) मौजूद हैं।`
          : `Insufficient stock! "${stockValidation.failedItem}" only has ${stockValidation.availablePieces} ladi (${stockValidation.availableFormatted}) available.`;
      setErrorMessage(msg);
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'गोदाम में स्टॉक कम है!' : 'Insufficient Godown Stock!',
        message: msg,
      });
      return;
    }

    const newBill: Bill = {
      id: generateUniqueId('bill'),
      billNumber: currentBillNumber,
      customerName: customerName.trim() || 'Cash Customer',
      customerPhone: customerPhone.trim(),
      items: [...cart],
      subtotal,
      discount: discount || 0,
      totalAmount: grandTotal,
      paymentMethod,
      isUdharPaid: paymentMethod !== 'udhar',
      createdAt: new Date().toISOString(),
    };

    onSaveBill(newBill);

    // Fire celebration confetti
    try {
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.8 },
      });
    } catch {
      // ignore
    }

    // Reset Form & Close Floating Cart Drawer
    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setDiscount(0);
    setErrorMessage(null);
    setIsCartOpen(false);
    setBillSeq(Math.floor(1000 + Math.random() * 9000));

    // Open Success Modal (WhatsApp share, Print, PDF)
    onOpenSuccessModal(newBill);
  };

  return (
    <div className="space-y-3 pb-36">
      {/* Compact Top Header Bar with Sleek Mode Switcher (New Sale Bill vs Old Pad Udhar Bill) */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 shadow-2xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
              {isOldPadBill
                ? lang === 'hi'
                  ? 'पुराना पैड उधार बिल'
                  : 'Old Pad Udhar Bill'
                : lang === 'hi'
                ? 'नया बिल (Billing)'
                : 'New Sale Bill'}
            </h2>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${
                isOldPadBill
                  ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/70 border-amber-300 dark:border-amber-800'
                  : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 dark:border-emerald-800'
              }`}
            >
              {currentBillNumber}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-slate-800 dark:text-slate-100 transition active:scale-95 flex items-center gap-1.5 text-xs font-extrabold shrink-0"
          >
            <ShoppingCart className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{lang === 'hi' ? 'कार्ट' : 'Cart'}</span>
            <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-black">
              {cart.length}
            </span>
          </button>
        </div>

        {/* Sleek 2-Mode Pill Toggle */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => handleToggleOldPadMode(false)}
            className={`py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition ${
              !isOldPadBill
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'नया बिल (स्टॉक कटेगा)' : 'New Bill (Stock Cut)'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleOldPadMode(true)}
            className={`py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition ${
              isOldPadBill
                ? 'bg-amber-600 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'पैड उधार (No Stock Cut)' : 'Old Pad Udhar (No Cut)'}</span>
          </button>
        </div>
      </div>

      {/* Sleek Old Pad Udhar Quick Entry Card (Only shown when Old Pad Udhar mode is active) */}
      <AnimatePresence>
        {isOldPadBill && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="bg-amber-50/70 dark:bg-amber-950/30 border-2 border-amber-300 dark:border-amber-800/80 rounded-2xl p-3.5 shadow-2xs space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    <span>
                      {lang === 'hi'
                        ? 'पुराना पैड उधार बिल चढ़ाएं'
                        : 'Add Old Pad Udhar Bill'}
                    </span>
                  </h3>
                  <p className="text-[10px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    <span>
                      {lang === 'hi'
                        ? 'गोदाम से स्टॉक बिल्कुल नहीं कटेगा • सिर्फ उधार व पेमेंट ट्रैक होगी'
                        : 'Inventory stock will NOT decrease • Tracks Udhar & Part Payments'}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            {/* Customer Name & Phone */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <User className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  placeholder={
                    lang === 'hi' ? 'ग्राहक का नाम (ज़रूरी) *' : 'Customer Name (Required) *'
                  }
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    setErrorMessage(null);
                  }}
                  className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl pl-8 pr-2.5 py-2 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-600"
                />
              </div>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="tel"
                  placeholder={lang === 'hi' ? 'मोबाइल नंबर (Optional)' : 'Phone Number (Optional)'}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-600"
                />
              </div>
            </div>

            {/* Pad Bill No & Old Bill Date */}
            <div className="grid grid-cols-2 gap-2">
              <div className="relative">
                <FileText className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  placeholder={
                    lang === 'hi' ? 'पैड बिल नं. (जैसे PAD-12)' : 'Pad Bill No. (e.g. PAD-12)'
                  }
                  value={customPadBillNo}
                  onChange={(e) => setCustomPadBillNo(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-600"
                />
              </div>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="date"
                  value={padBillDate}
                  onChange={(e) => setPadBillDate(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-2 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-amber-600"
                />
              </div>
            </div>

            {/* Bill Amount: Either from Cart items OR Direct Pad Bill Total input */}
            {cart.length > 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 block">
                    {lang === 'hi'
                      ? `नीचे लिस्ट से ${cart.length} सामान चुने गए हैं (स्टॉक नहीं कटेगा)`
                      : `${cart.length} items selected from list below (No stock cut)`}
                  </span>
                  <span className="text-sm font-black text-slate-900 dark:text-white">
                    {lang === 'hi' ? 'कुल पैड बिल:' : 'Total Pad Bill:'} ₹
                    {grandTotal.toLocaleString('en-IN')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCartOpen(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold hover:bg-amber-200 transition"
                >
                  {lang === 'hi' ? 'सामान देखें' : 'Edit Items'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                    {lang === 'hi'
                      ? 'कुल पैड बिल राशि ₹ (या नीचे से सामान चुनें) *'
                      : 'Total Pad Bill Amount ₹ (or pick items below) *'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder={lang === 'hi' ? 'जैसे: 3500' : 'e.g. 3500'}
                    value={directPadTotal}
                    onChange={(e) => {
                      setDirectPadTotal(e.target.value);
                      setErrorMessage(null);
                    }}
                    className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl px-3 py-2 text-xs font-black text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                    {lang === 'hi'
                      ? 'सामान विवरण / रिमार्क (Optional)'
                      : 'Items Summary / Remark (Optional)'}
                  </label>
                  <input
                    type="text"
                    placeholder={
                      lang === 'hi'
                        ? 'जैसे: पुराना पैड बिल / किराना सामान'
                        : 'e.g. Old Pad Kirana Items'
                    }
                    value={padNotes}
                    onChange={(e) => setPadNotes(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-600"
                  />
                </div>
              </div>
            )}

            {/* Optional: Already Paid Part Payment on Pad */}
            <div className="bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                  {lang === 'hi'
                    ? 'पैड में पहले से जमा राशि ₹ (अगर कुछ जमा हुआ हो):'
                    : 'Already Paid on Pad ₹ (if partial paid earlier):'}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={alreadyPaidOnPad}
                    onChange={(e) => {
                      setAlreadyPaidOnPad(e.target.value);
                      setErrorMessage(null);
                    }}
                    className="w-24 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-black text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-amber-600"
                  />
                  {parsedAlreadyPaid > 0 && (
                    <div className="flex rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setAlreadyPaidMethod('cash')}
                        className={`px-2 py-1 ${
                          alreadyPaidMethod === 'cash'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Cash
                      </button>
                      <button
                        type="button"
                        onClick={() => setAlreadyPaidMethod('upi')}
                        className={`px-2 py-1 ${
                          alreadyPaidMethod === 'upi'
                            ? 'bg-blue-600 text-white'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        UPI
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Live Calculation Summary Bar */}
              {effectivePadTotal > 0 && (
                <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-bold flex-wrap gap-2">
                  <span className="text-slate-600 dark:text-slate-400">
                    {lang === 'hi' ? 'कुल बिल:' : 'Total:'}{' '}
                    <strong className="text-slate-900 dark:text-white">
                      ₹{effectivePadTotal.toLocaleString('en-IN')}
                    </strong>
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {lang === 'hi' ? 'पहले जमा:' : 'Paid:'} ₹
                    {parsedAlreadyPaid.toLocaleString('en-IN')}
                  </span>
                  <span className="text-rose-600 dark:text-rose-400 font-black">
                    {lang === 'hi' ? 'अब बाकी उधार (Due):' : 'Net Due:'} ₹
                    {remainingPadDue.toLocaleString('en-IN')}
                  </span>
                </div>
              )}
            </div>

            {errorMessage && (
              <div className="p-2 bg-rose-50 dark:bg-rose-950/80 border border-rose-300 dark:border-rose-700 rounded-lg text-rose-700 dark:text-rose-200 text-[11px] font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleSubmitBill}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shadow-sm flex items-center justify-center gap-1.5 transition active:scale-98"
            >
              <BookOpen className="w-4 h-4" />
              <span>
                {lang === 'hi'
                  ? `पैड उधार बिल सेव करें (स्टॉक नहीं कटेगा)${
                      effectivePadTotal > 0
                        ? ` • बाकी ₹${remainingPadDue.toLocaleString('en-IN')}`
                        : ''
                    }`
                  : `Save Pad Udhar Bill (No Stock Cut)${
                      effectivePadTotal > 0
                        ? ` • Due ₹${remainingPadDue.toLocaleString('en-IN')}`
                        : ''
                    }`}
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Product Catalog / Quick Add to Cart Search */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 shadow-2xs space-y-2.5">
        {isOldPadBill && (
          <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800/60">
            {lang === 'hi'
              ? '💡 अगर पैड बिल में आइटम के नाम भी जोड़ने हैं तो नीचे से चुनें (0 स्टॉक वाला सामान भी जुड़ जाएगा और स्टॉक नहीं घटेगा):'
              : '💡 Optional: Pick products below if you want item names on the Pad Bill (0-stock items allowed, stock will not decrease):'}
          </div>
        )}

        {/* Search Input (Auto-blanks on item add!) */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder={
              lang === 'hi'
                ? 'सामान का नाम या बारकोड खोजें...'
                : 'Search product name or barcode...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-8 py-2.5 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-emerald-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Filter Buttons */}
        {categories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition active:scale-95 ${
                selectedCategory === 'all'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
              }`}
            >
              {lang === 'hi' ? 'सभी (All)' : 'All'}
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition active:scale-95 ${
                  selectedCategory === cat
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {/* Products Quick List */}
        {filteredProducts.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl space-y-2">
            <Package className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
              {products.length === 0
                ? lang === 'hi'
                  ? 'अभी इन्वेंटरी में कोई सामान नहीं है। पहले स्टॉक टैब में सामान जोड़ें।'
                  : 'No products in inventory yet. Add products from the Inventory tab first.'
                : lang === 'hi'
                ? `"${searchQuery}" से मिलता कोई सामान नहीं मिला।`
                : `No products found matching "${searchQuery}".`}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 pt-0.5">
            {filteredProducts.map((product) => {
              const cartItem = cart.find((item) => item.productId === product.id);
              const isInCart = Boolean(cartItem);
              const { cartons, loosePieces } = decomposePieces(
                product.totalPieces,
                product.packSize
              );
              const isOutOfStock = product.totalPieces <= 0;
              // Allow adding out-of-stock products when in Old Pad Udhar mode!
              const disableAddButton = isOutOfStock && !isOldPadBill;

              return (
                <div
                  key={product.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${
                    isInCart
                      ? isOldPadBill
                        ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-400 dark:border-amber-700'
                        : 'bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700'
                      : 'bg-slate-50 dark:bg-slate-900/80 hover:bg-slate-100/80 dark:hover:bg-slate-900 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h5 className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {product.name}
                      </h5>
                      {cartItem && (
                        <button
                          type="button"
                          onClick={() => setIsCartOpen(true)}
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded text-white flex items-center gap-1 ${
                            isOldPadBill ? 'bg-amber-600' : 'bg-emerald-600'
                          }`}
                        >
                          <span>
                            {cartItem.cartonQty > 0 ? `${cartItem.cartonQty} Box ` : ''}
                            {cartItem.pieceQty > 0 ? `${cartItem.pieceQty} Ladi` : ''}
                          </span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[10px] flex-wrap text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        1 Box = {product.packSize} Ladi
                      </span>
                      <span>•</span>
                      <span
                        className={
                          isOutOfStock
                            ? 'text-rose-600 dark:text-rose-400 font-bold'
                            : 'font-medium'
                        }
                      >
                        Stock: {cartons} Box, {loosePieces} Ladi
                      </span>
                    </div>
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                      ₹{product.salePriceCarton}/Box • ₹{product.salePricePiece}/Ladi
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={disableAddButton}
                    onClick={() => handleAddToCart(product)}
                    className={`px-3 py-2 rounded-xl font-bold text-xs flex items-center gap-1 shrink-0 transition active:scale-95 ${
                      disableAddButton
                        ? 'bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                        : isInCart
                        ? isOldPadBill
                          ? 'bg-amber-600 text-white shadow-2xs'
                          : 'bg-emerald-600 text-white shadow-2xs'
                        : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-white hover:border-emerald-500'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isInCart ? (lang === 'hi' ? 'और जोड़ें' : 'Add +1') : lang === 'hi' ? 'जोड़ें' : 'Add'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* PORTAL: Sleek Floating Cart Pill & Bottom Sheet Drawer (Never trapped by parent motion transform) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <>
            {/* Simple, Elegant Floating Cart Bar (Only visible when cart has items & drawer is closed) */}
            <AnimatePresence>
              {cart.length > 0 && !isCartOpen && (
                <div
                  className={`fixed left-0 right-0 z-30 flex justify-center px-4 pointer-events-none transition-all duration-300 ease-in-out ${
                    isBarsHidden ? 'bottom-4' : 'bottom-20'
                  }`}
                >
                  <motion.button
                    type="button"
                    initial={{ opacity: 0, y: 24, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 20, scale: 0.96 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    onClick={() => setIsCartOpen(true)}
                    className={`pointer-events-auto w-full max-w-sm rounded-2xl px-4 py-3 shadow-xl border flex items-center justify-between gap-3 transition active:scale-98 ${
                      !stockValidation.isValid
                        ? 'bg-rose-600 text-white border-rose-400'
                        : isOldPadBill
                        ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400/40'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0 font-black text-xs">
                        {cart.length}
                      </div>
                      <div className="text-left min-w-0">
                        <div className="text-xs font-black truncate">
                          {isOldPadBill
                            ? lang === 'hi'
                              ? `${cart.length} आइटम (पैड बिल • No Stock Cut)`
                              : `${cart.length} Items (Pad Bill • No Cut)`
                            : lang === 'hi'
                            ? `${cart.length} आइटम कार्ट में`
                            : `${cart.length} ${cart.length === 1 ? 'Item' : 'Items'} in Cart`}
                        </div>
                        <div className="text-[10px] text-white/85 font-semibold truncate">
                          {totalCartBoxes > 0 ? `${totalCartBoxes} Box ` : ''}
                          {totalCartLooseLadi > 0 ? `${totalCartLooseLadi} Ladi` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-black">
                        ₹{grandTotal.toLocaleString('en-IN')}
                      </span>
                      <span
                        className={`bg-white px-2.5 py-1 rounded-xl text-[11px] font-black flex items-center gap-0.5 shadow-2xs ${
                          isOldPadBill ? 'text-amber-800' : 'text-emerald-800'
                        }`}
                      >
                        <span>{lang === 'hi' ? 'कार्ट खोलें' : 'View Cart'}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </motion.button>
                </div>
              )}
            </AnimatePresence>

            {/* Smooth & Simple Cart Bottom Sheet Drawer */}
            <AnimatePresence>
              {isCartOpen && (
                <div
                  onClick={() => setIsCartOpen(false)}
                  className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
                >
                  <motion.div
                    onClick={(e) => e.stopPropagation()}
                    initial={{ opacity: 0, y: 80 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 80 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[88vh]"
                  >
                    {/* Simple Clean Drawer Header */}
                    <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                            isOldPadBill
                              ? 'bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400'
                              : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {isOldPadBill ? (
                            <BookOpen className="w-4 h-4" />
                          ) : (
                            <ShoppingCart className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <h3 className="font-black text-sm text-slate-900 dark:text-white">
                            {isOldPadBill
                              ? lang === 'hi'
                                ? 'पैड उधार बिल कार्ट (No Stock Cut)'
                                : 'Old Pad Bill Cart (No Stock Cut)'
                              : lang === 'hi'
                              ? 'बिल कार्ट (Bill Cart)'
                              : 'Bill Cart'}
                          </h3>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                            {cart.length} {lang === 'hi' ? 'आइटम' : 'Items'} • {currentBillNumber}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {cart.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setCart([])}
                            className="px-2.5 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-[11px] font-bold transition"
                          >
                            {lang === 'hi' ? 'साफ़ करें' : 'Clear'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsCartOpen(false)}
                          className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 transition"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Scrollable Cart Body */}
                    <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
                      {cart.length === 0 ? (
                        <div className="py-10 text-center text-slate-500 dark:text-slate-400 space-y-3">
                          <Package className="w-9 h-9 mx-auto text-slate-300 dark:text-slate-600" />
                          <p className="text-xs font-bold">
                            {lang === 'hi'
                              ? 'कार्ट खाली है। लिस्ट से सामान चुनें।'
                              : 'Cart is empty. Select products from the list.'}
                          </p>
                          <button
                            type="button"
                            onClick={() => setIsCartOpen(false)}
                            className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold"
                          >
                            {lang === 'hi' ? '+ सामान जोड़ें' : '+ Add Products'}
                          </button>
                        </div>
                      ) : (
                        <>
                          {/* Cart Items List */}
                          <div className="space-y-2">
                            {cart.map((item) => {
                              const product = products.find((p) => p.id === item.productId);
                              const availablePieces = product ? product.totalPieces : 0;
                              const isExceeded = !isOldPadBill && item.totalPieces > availablePieces;

                              return (
                                <div
                                  key={item.productId}
                                  className={`rounded-xl border p-2.5 transition ${
                                    isExceeded
                                      ? 'border-rose-400 bg-rose-50/40 dark:bg-rose-950/30'
                                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      <h4 className="font-extrabold text-xs text-slate-900 dark:text-white truncate">
                                        {item.productName}
                                      </h4>
                                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                        1 Box = {item.packSize} Ladi • ₹{item.totalAmount.toLocaleString('en-IN')}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveFromCart(item.productId)}
                                      className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  {/* Compact Box & Ladi Steppers */}
                                  <div className="mt-2 grid grid-cols-2 gap-2">
                                    {/* Box Qty */}
                                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5">
                                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 px-0.5">
                                        <span>Box</span>
                                        <span>₹{item.cartonPrice}</span>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleUpdateItemQty(
                                              item.productId,
                                              Math.max(0, item.cartonQty - 1),
                                              item.pieceQty
                                            )
                                          }
                                          className="w-7 h-7 rounded bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center text-sm active:scale-95"
                                        >
                                          -
                                        </button>
                                        <input
                                          type="number"
                                          min="0"
                                          value={item.cartonQty === 0 ? '' : item.cartonQty}
                                          placeholder="0"
                                          onChange={(e) =>
                                            handleUpdateItemQty(
                                              item.productId,
                                              parseInt(e.target.value) || 0,
                                              item.pieceQty
                                            )
                                          }
                                          className="w-full text-center font-black text-xs bg-transparent py-1 text-slate-900 dark:text-white focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleUpdateItemQty(
                                              item.productId,
                                              item.cartonQty + 1,
                                              item.pieceQty
                                            )
                                          }
                                          className="w-7 h-7 rounded bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center text-sm active:scale-95"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>

                                    {/* Ladi Qty */}
                                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5">
                                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 px-0.5">
                                        <span>Ladi</span>
                                        <span>₹{item.piecePrice}</span>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleUpdateItemQty(
                                              item.productId,
                                              item.cartonQty,
                                              Math.max(0, item.pieceQty - 1)
                                            )
                                          }
                                          className="w-7 h-7 rounded bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center text-sm active:scale-95"
                                        >
                                          -
                                        </button>
                                        <input
                                          type="number"
                                          min="0"
                                          value={item.pieceQty === 0 ? '' : item.pieceQty}
                                          placeholder="0"
                                          onChange={(e) =>
                                            handleUpdateItemQty(
                                              item.productId,
                                              item.cartonQty,
                                              parseInt(e.target.value) || 0
                                            )
                                          }
                                          className="w-full text-center font-black text-xs bg-transparent py-1 text-slate-900 dark:text-white focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleUpdateItemQty(
                                              item.productId,
                                              item.cartonQty,
                                              item.pieceQty + 1
                                            )
                                          }
                                          className="w-7 h-7 rounded bg-slate-100 dark:bg-slate-800 font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center text-sm active:scale-95"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                  </div>

                                  {isExceeded && (
                                    <div className="mt-1.5 text-[10px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        {lang === 'hi'
                                          ? `स्टॉक केवल ${availablePieces} लड़ी उपलब्ध है।`
                                          : `Only ${availablePieces} ladi available in stock.`}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Compact Customer & Payment Details */}
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-2.5 bg-slate-50/40 dark:bg-slate-800/30">
                            {/* 1-Tap Old Pad Bill Toggle right inside Cart Drawer */}
                            <button
                              type="button"
                              onClick={() => handleToggleOldPadMode(!isOldPadBill)}
                              className={`w-full p-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                                isOldPadBill
                                  ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-400 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <BookOpen
                                  className={`w-4 h-4 shrink-0 ${
                                    isOldPadBill ? 'text-amber-600' : 'text-slate-400'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <div className="text-[11px] font-extrabold truncate">
                                    {lang === 'hi'
                                      ? 'पुराना पैड उधार बिल (स्टॉक न काटें)'
                                      : 'Old Pad Udhar Bill (Do Not Cut Stock)'}
                                  </div>
                                  <div className="text-[9px] text-slate-500 dark:text-slate-400 truncate">
                                    {lang === 'hi'
                                      ? 'पहले बिक चुके माल का सिर्फ उधार पेमेंट ट्रैक करें'
                                      : 'Track udhar payment for already sold pad items'}
                                  </div>
                                </div>
                              </div>
                              <div
                                className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                                  isOldPadBill ? 'bg-amber-600' : 'bg-slate-300 dark:bg-slate-700'
                                }`}
                              >
                                <div
                                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                                    isOldPadBill ? 'translate-x-4' : 'translate-x-0'
                                  }`}
                                />
                              </div>
                            </button>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="relative">
                                <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                                <input
                                  type="text"
                                  placeholder={
                                    isOldPadBill
                                      ? lang === 'hi'
                                        ? 'ग्राहक नाम (ज़रूरी) *'
                                        : 'Customer Name *'
                                      : lang === 'hi'
                                      ? 'ग्राहक नाम (Optional)'
                                      : 'Customer Name'
                                  }
                                  value={customerName}
                                  onChange={(e) => setCustomerName(e.target.value)}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-2 py-1.5 text-xs font-semibold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                                />
                              </div>
                              <div className="relative">
                                <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                                <input
                                  type="tel"
                                  placeholder={lang === 'hi' ? 'मोबाइल नंबर' : 'Phone Number'}
                                  value={customerPhone}
                                  onChange={(e) => setCustomerPhone(e.target.value)}
                                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-2 py-1.5 text-xs font-semibold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                                />
                              </div>
                            </div>

                            {isOldPadBill ? (
                              <div className="grid grid-cols-2 gap-2 pt-0.5">
                                <div>
                                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">
                                    {lang === 'hi' ? 'पैड बिल नं. (Optional)' : 'Pad Bill No.'}
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="e.g. PAD-101"
                                    value={customPadBillNo}
                                    onChange={(e) => setCustomPadBillNo(e.target.value)}
                                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-white focus:outline-none focus:border-amber-500"
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">
                                    {lang === 'hi'
                                      ? 'पैड में पहले से जमा ₹'
                                      : 'Already Paid on Pad ₹'}
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    placeholder="0"
                                    value={alreadyPaidOnPad}
                                    onChange={(e) => setAlreadyPaidOnPad(e.target.value)}
                                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-black text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-amber-500"
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="grid grid-cols-3 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setPaymentMethod('cash')}
                                  className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition ${
                                    paymentMethod === 'cash'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  <Banknote className="w-3.5 h-3.5" />
                                  <span>{lang === 'hi' ? 'नकद' : 'Cash'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPaymentMethod('upi')}
                                  className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition ${
                                    paymentMethod === 'upi'
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  <Smartphone className="w-3.5 h-3.5" />
                                  <span>UPI</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPaymentMethod('udhar')}
                                  className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition ${
                                    paymentMethod === 'udhar'
                                      ? 'bg-amber-600 text-white'
                                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  <span>{lang === 'hi' ? 'उधार' : 'Udhar'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Sticky Drawer Footer: Discount, Grand Total & Save Bill Button */}
                    {cart.length > 0 && (
                      <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5 shrink-0">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500 dark:text-slate-400 font-semibold">
                              {lang === 'hi' ? 'छूट (Discount): ₹' : 'Discount: ₹'}
                            </span>
                            <input
                              type="number"
                              min="0"
                              value={discount === 0 ? '' : discount}
                              placeholder="0"
                              onChange={(e) => setDiscount(Math.max(0, parseInt(e.target.value) || 0))}
                              className="w-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>

                          <div className="text-right">
                            <span className="text-[10px] text-slate-400 font-bold uppercase block">
                              {isOldPadBill && parsedAlreadyPaid > 0
                                ? lang === 'hi'
                                  ? `कुल ₹${grandTotal} • बाकी उधार`
                                  : `Total ₹${grandTotal} • Net Due`
                                : lang === 'hi'
                                ? 'कुल बिल'
                                : 'Grand Total'}
                            </span>
                            <span className="text-lg font-black text-slate-900 dark:text-white">
                              ₹
                              {(isOldPadBill
                                ? Math.max(0, grandTotal - parsedAlreadyPaid)
                                : grandTotal
                              ).toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>

                        {errorMessage && (
                          <div className="p-2 bg-rose-50 dark:bg-rose-950/80 border border-rose-300 dark:border-rose-700 rounded-lg text-rose-700 dark:text-rose-200 text-[11px] font-bold flex items-center gap-1.5">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{errorMessage}</span>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={!stockValidation.isValid || cart.length === 0}
                          onClick={handleSubmitBill}
                          className={`w-full py-3 rounded-xl font-black text-xs shadow-md flex items-center justify-center gap-1.5 transition active:scale-98 ${
                            stockValidation.isValid && cart.length > 0
                              ? isOldPadBill
                                ? 'bg-amber-600 hover:bg-amber-500 text-white'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-slate-300 dark:bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {isOldPadBill ? (
                            <BookOpen className="w-4 h-4" />
                          ) : (
                            <Sparkles className="w-4 h-4" />
                          )}
                          <span>
                            {isOldPadBill
                              ? lang === 'hi'
                                ? `पैड उधार बिल सेव करें (No Stock Cut) • ₹${Math.max(
                                    0,
                                    grandTotal - parsedAlreadyPaid
                                  ).toLocaleString('en-IN')}`
                                : `Save Pad Udhar Bill (No Stock Cut) • ₹${Math.max(
                                    0,
                                    grandTotal - parsedAlreadyPaid
                                  ).toLocaleString('en-IN')}`
                              : lang === 'hi'
                              ? `बिल सेव करें • ₹${grandTotal.toLocaleString('en-IN')}`
                              : `Save Bill • ₹${grandTotal.toLocaleString('en-IN')}`}
                          </span>
                        </button>
                      </div>
                    )}
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </>,
          document.body
        )}
    </div>
  );
};
