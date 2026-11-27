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

  // Auto-generate Bill Number based on timestamp / random sequence
  const currentBillNumber = useMemo(() => {
    const randomSeq = Math.floor(1000 + Math.random() * 9000);
    return `INV-${new Date().getFullYear()}-${randomSeq}`;
  }, []);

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

  // Validation: Check if any item exceeds available pieces in stock!
  const stockValidation = useMemo(() => {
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
  }, [cart, products, lang]);

  // Calculations
  const subtotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.totalAmount, 0);
  }, [cart]);

  const grandTotal = useMemo(() => {
    return Math.max(0, Math.round(subtotal - (discount || 0)));
  }, [subtotal, discount]);

  const totalCartBoxes = useMemo(
    () => cart.reduce((acc, item) => acc + item.cartonQty, 0),
    [cart]
  );
  const totalCartLooseLadi = useMemo(
    () => cart.reduce((acc, item) => acc + item.pieceQty, 0),
    [cart]
  );

  // Submit and Save Bill
  const handleSubmitBill = () => {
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

    // Open Success Modal (WhatsApp share, Print, PDF)
    onOpenSuccessModal(newBill);
  };

  return (
    <div className="space-y-3 pb-36">
      {/* Compact Top Header Bar */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
            {lang === 'hi' ? 'नया बिल (Billing)' : 'New Sale Bill'}
          </h2>
          <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
            {currentBillNumber}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsCartOpen(true)}
          className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-slate-800 dark:text-slate-100 transition active:scale-95 flex items-center gap-1.5 text-xs font-extrabold"
        >
          <ShoppingCart className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{lang === 'hi' ? 'कार्ट' : 'Cart'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-black">
            {cart.length}
          </span>
        </button>
      </div>

      {/* Product Catalog / Quick Add to Cart Search */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 shadow-2xs space-y-2.5">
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

              return (
                <div
                  key={product.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${
                    isInCart
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700'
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
                          className="text-[10px] font-black px-1.5 py-0.5 rounded bg-emerald-600 text-white flex items-center gap-1"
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
                    disabled={isOutOfStock}
                    onClick={() => handleAddToCart(product)}
                    className={`px-3 py-2 rounded-xl font-bold text-xs flex items-center gap-1 shrink-0 transition active:scale-95 ${
                      isOutOfStock
                        ? 'bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                        : isInCart
                        ? 'bg-emerald-600 text-white shadow-2xs'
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
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0 font-black text-xs">
                        {cart.length}
                      </div>
                      <div className="text-left min-w-0">
                        <div className="text-xs font-black truncate">
                          {lang === 'hi'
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
                      <span className="bg-white text-emerald-800 px-2.5 py-1 rounded-xl text-[11px] font-black flex items-center gap-0.5 shadow-2xs">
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
                    className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[86vh]"
                  >
                    {/* Simple Clean Drawer Header */}
                    <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                          <ShoppingCart className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="font-black text-sm text-slate-900 dark:text-white">
                            {lang === 'hi' ? 'बिल कार्ट (Bill Cart)' : 'Bill Cart'}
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
                              const isExceeded = item.totalPieces > availablePieces;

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
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-2 bg-slate-50/40 dark:bg-slate-800/30">
                            <div className="grid grid-cols-2 gap-2">
                              <div className="relative">
                                <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                                <input
                                  type="text"
                                  placeholder={lang === 'hi' ? 'ग्राहक नाम (Optional)' : 'Customer Name'}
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
                              {lang === 'hi' ? 'कुल बिल' : 'Grand Total'}
                            </span>
                            <span className="text-lg font-black text-slate-900 dark:text-white">
                              ₹{grandTotal.toLocaleString('en-IN')}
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
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : 'bg-slate-300 dark:bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>
                            {lang === 'hi'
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
