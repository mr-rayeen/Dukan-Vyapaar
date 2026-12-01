import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bill,
  BillingPreset,
  BillingPresetItem,
  BillItem,
  PaymentMethod,
  Product,
  ShopSettings,
} from '../../types';
import { calculateItemTotal, decomposePieces, formatStock } from '../../utils/stockLogic';
import {
  getTodayDateInput,
  isNotTodayDateInput,
  formatShortDisplayDate,
  dateInputToIso,
} from '../../utils/dateUtils';
import { getStoredBillingPresets, saveStoredBillingPresets } from '../../utils/storage';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import { getProductImages } from '../../utils/imageUtils';
import { CustomerNameAutocomplete } from '../common/CustomerNameAutocomplete';
import { ProductImageViewerModal } from '../common/ProductImageViewerModal';
import { ProductCataloguePage } from './ProductCataloguePage';
import { UpiQrScannerCard } from './UpiQrScannerCard';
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
  ChevronLeft,
  BookOpen,
  ShieldCheck,
  Calendar,
  FileText,
  Gift,
  Tag,
  Shuffle,
  Layers,
  Clock,
  Check,
  RotateCcw,
  ZoomIn,
  QrCode,
  Images,
  LayoutGrid,
} from 'lucide-react';

interface BillingScreenProps {
  products: Product[];
  bills?: Bill[];
  settings: ShopSettings;
  lang: 'hi' | 'en';
  onSaveBill: (bill: Bill) => void;
  onOpenSuccessModal: (bill: Bill) => void;
  isBarsHidden?: boolean;
}

interface ActiveCartDraft {
  cart?: BillItem[];
  isOldPadBill?: boolean;
  recentlyAddedIds?: string[];
  selectedBulkProductIds?: string[];
  isSmartSettleEnabled?: boolean;
  smartSettleWaiver?: number;
  cartSchemeFreeQty?: number;
  cartSchemeFreeProductId?: string;
  customerName?: string;
  customerPhone?: string;
  paymentMethod?: PaymentMethod;
  discount?: number;
  customPadBillNo?: string;
  directPadTotal?: string;
  alreadyPaidOnPad?: string;
  alreadyPaidMethod?: 'cash' | 'upi';
  padNotes?: string;
}

const CART_DRAFT_STORAGE_KEY = 'dukaan_active_cart_draft_v1';

const loadStoredCartDraft = (): ActiveCartDraft => {
  try {
    const raw = localStorage.getItem(CART_DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const BillingScreen: React.FC<BillingScreenProps> = ({
  products,
  bills,
  settings,
  lang,
  onSaveBill,
  onOpenSuccessModal,
  isBarsHidden = false,
}) => {
  const initialCartDraft = useMemo(() => loadStoredCartDraft(), []);

  // Billing Mode: normal sale bill vs old pad udhar bill (no stock deduction)
  const [isOldPadBill, setIsOldPadBill] = useState<boolean>(() => Boolean(initialCartDraft.isOldPadBill));

  // Search & Cart state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [cart, setCart] = useState<BillItem[]>(() =>
    Array.isArray(initialCartDraft.cart) ? initialCartDraft.cart : []
  );
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Track recently added product IDs so recently added items automatically float to the very top of the billing list
  const [recentlyAddedIds, setRecentlyAddedIds] = useState<string[]>(() =>
    Array.isArray(initialCartDraft.recentlyAddedIds) ? initialCartDraft.recentlyAddedIds : []
  );

  // Track which cart items have custom rate editor expanded (hidden by default!)
  const [customRateOpenMap, setCustomRateOpenMap] = useState<Record<string, boolean>>({});

  // Multi-Select Bulk Price Change inside Cart Drawer (Always-on checkboxes + Floating 'Bulk Price Edit' button + Modal)
  const [isBulkPriceModalOpen, setIsBulkPriceModalOpen] = useState<boolean>(false);
  const [selectedBulkProductIds, setSelectedBulkProductIds] = useState<string[]>(() =>
    Array.isArray(initialCartDraft.selectedBulkProductIds)
      ? initialCartDraft.selectedBulkProductIds
      : []
  );
  const [bulkPiecePriceInput, setBulkPiecePriceInput] = useState<string>('');
  const [bulkCartonPriceInput, setBulkCartonPriceInput] = useState<string>('');

  // Smart Settle Toggle state inside Cart View (e.g. 293 -> 290 with ₹3 waiver, marks bill 100% paid with ₹0 due & ledger note)
  const [isSmartSettleEnabled, setIsSmartSettleEnabled] = useState<boolean>(() =>
    Boolean(initialCartDraft.isSmartSettleEnabled)
  );
  const [smartSettleWaiver, setSmartSettleWaiver] = useState<number>(() =>
    typeof initialCartDraft.smartSettleWaiver === 'number' ? initialCartDraft.smartSettleWaiver : 0
  );

  // Product Image Showcase Viewer & Full-Page Product Catalogue State
  const [viewerProduct, setViewerProduct] = useState<Product | null>(null);
  const [viewerInitialIndex, setViewerInitialIndex] = useState<number>(0);
  const [isCataloguePageOpen, setIsCataloguePageOpen] = useState<boolean>(false);
  const [catalogueInitialProduct, setCatalogueInitialProduct] = useState<Product | null>(null);
  const [productSlideMap] = useState<Record<string, number>>({});

  // UPI QR Code display states during Billing
  const [showTopUpiQr, setShowTopUpiQr] = useState<boolean>(false);
  const [showCartUpiQr, setShowCartUpiQr] = useState<boolean>(false);

  // Whole-Cart Scheme state (e.g. 20 ladi par 1 ladi free across entire cart!)
  const [isCartSchemeOpen, setIsCartSchemeOpen] = useState<boolean>(false);
  const [cartSchemeFreeQty, setCartSchemeFreeQty] = useState<number>(() =>
    typeof initialCartDraft.cartSchemeFreeQty === 'number' ? initialCartDraft.cartSchemeFreeQty : 0
  );
  const [cartSchemeFreeProductId, setCartSchemeFreeProductId] = useState<string>(() =>
    typeof initialCartDraft.cartSchemeFreeProductId === 'string'
      ? initialCartDraft.cartSchemeFreeProductId
      : ''
  );

  // Custom Mix / Presets state
  const [presets, setPresets] = useState<BillingPreset[]>(() => getStoredBillingPresets());
  const [isPresetModalOpen, setIsPresetModalOpen] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>('');
  const [newPresetMode, setNewPresetMode] = useState<'random_mix' | 'fixed_bundle'>('random_mix');
  const [newPresetCategory, setNewPresetCategory] = useState<string>('all');
  const [newPresetCount, setNewPresetCount] = useState<string>('12');
  const [newPresetLadiEach, setNewPresetLadiEach] = useState<string>('1');
  const [selectedBundleProductIds, setSelectedBundleProductIds] = useState<Record<string, number>>({});

  useEffect(() => {
    try {
      saveStoredBillingPresets(presets);
    } catch {
      // ignore storage quota errors
    }
  }, [presets]);

  // Customer & Payment state
  const [customerName, setCustomerName] = useState(() => initialCartDraft.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(() => initialCartDraft.customerPhone || '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() =>
    initialCartDraft.paymentMethod || 'cash'
  );
  const [discount, setDiscount] = useState<number>(() =>
    typeof initialCartDraft.discount === 'number' ? initialCartDraft.discount : 0
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Old Pad Udhar specific fields
  const [customPadBillNo, setCustomPadBillNo] = useState<string>(() =>
    initialCartDraft.customPadBillNo || ''
  );
  const [padBillDate, setPadBillDate] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  });
  const [directPadTotal, setDirectPadTotal] = useState<string>(() =>
    initialCartDraft.directPadTotal || ''
  );
  const [alreadyPaidOnPad, setAlreadyPaidOnPad] = useState<string>(() =>
    initialCartDraft.alreadyPaidOnPad || ''
  );
  const [alreadyPaidMethod, setAlreadyPaidMethod] = useState<'cash' | 'upi'>(() =>
    initialCartDraft.alreadyPaidMethod || 'cash'
  );
  const [padNotes, setPadNotes] = useState<string>(() => initialCartDraft.padNotes || '');

  // Persist active cart and billing draft to localStorage so items stay in cart even if app is closed or reopened
  useEffect(() => {
    try {
      const draft: ActiveCartDraft = {
        cart,
        isOldPadBill,
        recentlyAddedIds,
        selectedBulkProductIds: selectedBulkProductIds.filter((id) =>
          cart.some((item) => item.productId === id)
        ),
        isSmartSettleEnabled,
        smartSettleWaiver,
        cartSchemeFreeQty,
        cartSchemeFreeProductId,
        customerName,
        customerPhone,
        paymentMethod,
        discount,
        customPadBillNo,
        directPadTotal,
        alreadyPaidOnPad,
        alreadyPaidMethod,
        padNotes,
      };
      localStorage.setItem(CART_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // ignore storage quota errors
    }
  }, [
    cart,
    isOldPadBill,
    recentlyAddedIds,
    selectedBulkProductIds,
    isSmartSettleEnabled,
    smartSettleWaiver,
    cartSchemeFreeQty,
    cartSchemeFreeProductId,
    customerName,
    customerPhone,
    paymentMethod,
    discount,
    customPadBillNo,
    directPadTotal,
    alreadyPaidOnPad,
    alreadyPaidMethod,
    padNotes,
  ]);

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

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  // Filter products for quick search AND sort recently added items to the very top!
  const filteredProducts = useMemo(() => {
    let list = [...products];
    if (selectedCategory !== 'all') {
      list = list.filter((p) => p.category === selectedCategory);
    }
    if (searchQuery.trim()) {
      list = list.filter((p) =>
        matchesSpaceInsensitive(searchQuery, p.name, p.hindiName, p.category, p.barcode)
      );
    }

    // Sort so recently added products appear at the very top (most recently added first)
    if (recentlyAddedIds.length > 0) {
      const recentRank = new Map<string, number>();
      recentlyAddedIds.forEach((id, idx) => {
        recentRank.set(id, idx);
      });

      list.sort((a, b) => {
        const rankA = recentRank.has(a.id) ? recentRank.get(a.id)! : Number.MAX_SAFE_INTEGER;
        const rankB = recentRank.has(b.id) ? recentRank.get(b.id)! : Number.MAX_SAFE_INTEGER;
        if (rankA !== rankB) {
          return rankA - rankB;
        }
        return 0;
      });
    }

    return list;
  }, [products, searchQuery, selectedCategory, recentlyAddedIds]);

  const markProductRecentlyAdded = (productId: string) => {
    setRecentlyAddedIds((prev) => [productId, ...prev.filter((id) => id !== productId)]);
  };

  // Add product to cart, move it to top of recent list, and blank the search bar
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
        duration: 1400,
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
        duration: 1500,
      });
    }

    // Default free product for whole-cart scheme if none selected yet
    if (!cartSchemeFreeProductId) {
      setCartSchemeFreeProductId(product.id);
    }

    // Move this item to the very top of the product list so the user can immediately tap +1 again!
    markProductRecentlyAdded(product.id);

    // Automatically blank out the search query so user doesn't have to clear it manually
    if (searchQuery !== '') {
      setSearchQuery('');
    }
    setErrorMessage(null);
  };

  // Quick Add +1 Full Box to Cart (Used by Billing Photo Carousel & Carousel Modal)
  const handleAddBoxToCart = (product: Product) => {
    const existingIndex = cart.findIndex((item) => item.productId === product.id);
    if (existingIndex > -1) {
      const item = cart[existingIndex];
      const newCartonQty = item.cartonQty + 1;
      const newTotalPieces = newCartonQty * item.packSize + item.pieceQty;
      if (!isOldPadBill && newTotalPieces > product.totalPieces) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'गोदाम में स्टॉक कम है!' : 'Stock Limit Reached',
          message:
            lang === 'hi'
              ? `"${product.name}" का कुल स्टॉक केवल ${product.totalPieces} लड़ी है।`
              : `Only ${product.totalPieces} ladi available for "${product.name}".`,
        });
        return;
      }
      const updated = [...cart];
      updated[existingIndex] = {
        ...item,
        cartonQty: newCartonQty,
        totalPieces: newTotalPieces,
        totalAmount: calculateItemTotal(
          newCartonQty,
          item.pieceQty,
          item.cartonPrice,
          item.piecePrice
        ),
      };
      setCart(updated);
      showToast({
        type: 'info',
        title: lang === 'hi' ? '+1 बॉक्स कार्ट में जोड़ा गया' : 'Added +1 Box to Cart',
        message: `${product.name} (${newCartonQty} Box${item.pieceQty > 0 ? ` + ${item.pieceQty} Ladi` : ''})`,
        duration: 1400,
      });
    } else {
      if (!isOldPadBill && product.totalPieces < product.packSize) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'पूरा बॉक्स स्टॉक में नहीं है' : 'Full Box Not in Stock',
          message:
            lang === 'hi'
              ? `"${product.name}" में 1 बॉक्स (${product.packSize} लड़ी) से कम स्टॉक (${product.totalPieces} लड़ी) है।`
              : `"${product.name}" has less than 1 full box (${product.totalPieces}/${product.packSize} ladi).`,
        });
        return;
      }
      const cartonQty = 1;
      const pieceQty = 0;
      const totalPieces = product.packSize;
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
        title: lang === 'hi' ? '1 बॉक्स कार्ट में जोड़ा गया' : 'Added 1 Box to Cart',
        message: `${product.name} (1 Box = ${product.packSize} Ladi)`,
        duration: 1500,
      });
    }
    if (!cartSchemeFreeProductId) {
      setCartSchemeFreeProductId(product.id);
    }
    markProductRecentlyAdded(product.id);
    setErrorMessage(null);
  };

  // Update Carton / Piece / Custom Prices for an item in cart
  const handleUpdateCartItem = (
    productId: string,
    updates: {
      cartonQty?: number;
      pieceQty?: number;
      cartonPrice?: number;
      piecePrice?: number;
    }
  ) => {
    const updated = cart.map((item) => {
      if (item.productId === productId) {
        const safeCarton =
          updates.cartonQty !== undefined ? Math.max(0, updates.cartonQty) : item.cartonQty;
        const safePiece =
          updates.pieceQty !== undefined ? Math.max(0, updates.pieceQty) : item.pieceQty;
        const safeCartonPrice =
          updates.cartonPrice !== undefined ? Math.max(0, updates.cartonPrice) : item.cartonPrice;
        const safePiecePrice =
          updates.piecePrice !== undefined ? Math.max(0, updates.piecePrice) : item.piecePrice;

        const totalPieces = safeCarton * item.packSize + safePiece;
        const totalAmount = calculateItemTotal(
          safeCarton,
          safePiece,
          safeCartonPrice,
          safePiecePrice
        );
        return {
          ...item,
          cartonQty: safeCarton,
          pieceQty: safePiece,
          cartonPrice: safeCartonPrice,
          piecePrice: safePiecePrice,
          totalPieces,
          totalAmount,
        };
      }
      return item;
    });
    setCart(updated);
    setErrorMessage(null);
  };

  // Wrapper for simple qty updates
  const handleUpdateItemQty = (productId: string, cartonQty: number, pieceQty: number) => {
    handleUpdateCartItem(productId, { cartonQty, pieceQty });
    markProductRecentlyAdded(productId);
  };

  const handleRemoveFromCart = (productId: string) => {
    const removed = cart.find((item) => item.productId === productId);
    const nextCart = cart.filter((item) => item.productId !== productId);
    setCart(nextCart);
    setSelectedBulkProductIds((prev) => prev.filter((id) => id !== productId));
    if (nextCart.length === 0) {
      setCartSchemeFreeQty(0);
      setIsCartSchemeOpen(false);
      setIsBulkPriceModalOpen(false);
      setSelectedBulkProductIds([]);
      setIsSmartSettleEnabled(false);
      setSmartSettleWaiver(0);
    } else if (cartSchemeFreeProductId === productId) {
      setCartSchemeFreeProductId(nextCart[0].productId);
    }
    if (removed) {
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'कार्ट से आइटम हटाया गया' : 'Removed from Cart',
        message: removed.productName,
        duration: 1500,
      });
    }
  };

  // Unified category resolver for any cart product
  const getCartItemCategory = (productId: string): string => {
    const prod = products.find((p) => p.id === productId);
    return prod?.category?.trim() || (lang === 'hi' ? 'अन्य (General)' : 'General');
  };

  // Multi-Select Bulk Price Helpers inside Cart
  const handleToggleBulkSelectProduct = (productId: string) => {
    setSelectedBulkProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const handleSelectAllBulkProducts = () => {
    setSelectedBulkProductIds(cart.map((item) => item.productId));
  };

  const handleClearBulkSelection = () => {
    setSelectedBulkProductIds([]);
  };

  const handleSelectBulkByCategory = (categoryName: string) => {
    const matchingIds = cart
      .filter((item) => getCartItemCategory(item.productId) === categoryName)
      .map((item) => item.productId);

    setSelectedBulkProductIds((prev) => {
      const allAlreadySelected =
        matchingIds.length > 0 && matchingIds.every((id) => prev.includes(id));
      if (allAlreadySelected) {
        return prev.filter((id) => !matchingIds.includes(id));
      }
      return Array.from(new Set([...prev, ...matchingIds]));
    });
  };

  const handleApplyBulkPriceToSelected = () => {
    if (selectedBulkProductIds.length === 0) {
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'कोई आइटम नहीं चुना गया' : 'No Items Selected',
        message:
          lang === 'hi'
            ? 'कृपया पहले चेकबॉक्स से उन आइटम्स को चुनें जिनका रेट एक साथ बदलना है।'
            : 'Please select items using the checkboxes first.',
      });
      return;
    }

    const hasPieceRate = bulkPiecePriceInput.trim() !== '';
    const hasCartonRate = bulkCartonPriceInput.trim() !== '';
    const parsedPieceRate = parseFloat(bulkPiecePriceInput);
    const parsedCartonRate = parseFloat(bulkCartonPriceInput);

    if (
      (!hasPieceRate && !hasCartonRate) ||
      (hasPieceRate && (isNaN(parsedPieceRate) || parsedPieceRate < 0)) ||
      (hasCartonRate && (isNaN(parsedCartonRate) || parsedCartonRate < 0))
    ) {
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'नया रेट दर्ज करें' : 'Enter New Rate',
        message:
          lang === 'hi'
            ? 'कृपया नया लड़ी रेट (₹/Ladi) या बॉक्स रेट (₹/Box) दर्ज करें।'
            : 'Please enter a valid new Ladi price or Box price.',
      });
      return;
    }

    const updatedCart = cart.map((item) => {
      if (!selectedBulkProductIds.includes(item.productId)) {
        return item;
      }
      const nextPiecePrice =
        hasPieceRate && !isNaN(parsedPieceRate) ? Math.max(0, parsedPieceRate) : item.piecePrice;
      const nextCartonPrice =
        hasCartonRate && !isNaN(parsedCartonRate)
          ? Math.max(0, parsedCartonRate)
          : item.cartonPrice;
      const nextTotalAmount = calculateItemTotal(
        item.cartonQty,
        item.pieceQty,
        nextCartonPrice,
        nextPiecePrice
      );
      return {
        ...item,
        piecePrice: nextPiecePrice,
        cartonPrice: nextCartonPrice,
        totalAmount: nextTotalAmount,
      };
    });

    setCart(updatedCart);
    setErrorMessage(null);

    const rateSummaryParts: string[] = [];
    if (hasPieceRate && !isNaN(parsedPieceRate)) {
      rateSummaryParts.push(`₹${parsedPieceRate}/Ladi`);
    }
    if (hasCartonRate && !isNaN(parsedCartonRate)) {
      rateSummaryParts.push(`₹${parsedCartonRate}/Box`);
    }

    showToast({
      type: 'success',
      title:
        lang === 'hi'
          ? `✨ ${selectedBulkProductIds.length} आइटम का रेट बदल गया!`
          : `✨ Updated Price for ${selectedBulkProductIds.length} Items!`,
      message:
        lang === 'hi'
          ? `नया रेट (${rateSummaryParts.join(' • ')}) चुने गए सभी ${selectedBulkProductIds.length} आइटम्स पर लागू हो गया।`
          : `Applied ${rateSummaryParts.join(' • ')} to ${selectedBulkProductIds.length} selected items.`,
    });

    setBulkPiecePriceInput('');
    setBulkCartonPriceInput('');
    setIsBulkPriceModalOpen(false);
  };

  const handleResetBulkPriceToDefault = () => {
    const targetIds =
      selectedBulkProductIds.length > 0
        ? selectedBulkProductIds
        : cart.map((item) => item.productId);

    const updatedCart = cart.map((item) => {
      if (!targetIds.includes(item.productId)) return item;
      const prod = products.find((p) => p.id === item.productId);
      if (!prod) return item;
      const nextTotalAmount = calculateItemTotal(
        item.cartonQty,
        item.pieceQty,
        prod.salePriceCarton,
        prod.salePricePiece
      );
      return {
        ...item,
        cartonPrice: prod.salePriceCarton,
        piecePrice: prod.salePricePiece,
        totalAmount: nextTotalAmount,
      };
    });

    setCart(updatedCart);
    showToast({
      type: 'info',
      title: lang === 'hi' ? 'डिफ़ॉल्ट रेट रीसेट हो गया' : 'Default Prices Restored',
      message:
        lang === 'hi'
          ? `${targetIds.length} आइटम का डिफ़ॉल्ट स्टोर रेट लागू कर दिया गया।`
          : `Restored default prices for ${targetIds.length} items.`,
    });
  };

  // Apply a Preset (Random Mix Box OR Fixed Custom Bundle) with 1 Click!
  const handleApplyPreset = (preset: BillingPreset) => {
    if (products.length === 0) {
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'कोई सामान नहीं है' : 'No Products Available',
        message:
          lang === 'hi'
            ? 'पहले स्टॉक टैब में सामान जोड़ें।'
            : 'Please add products in the Inventory tab first.',
      });
      return;
    }

    if (preset.mode === 'random_mix') {
      const ladiEach = Math.max(1, preset.pieceQtyPerItem || 1);
      const countToPick = Math.max(1, preset.randomItemCount || 12);

      // Filter eligible products by category and available stock (unless Old Pad mode)
      let pool = products.filter((p) => {
        if (preset.categoryFilter && preset.categoryFilter !== 'all') {
          if (p.category !== preset.categoryFilter) return false;
        }
        if (!isOldPadBill && p.totalPieces < ladiEach) {
          return false;
        }
        return true;
      });

      // Fallback: if category filter didn't match enough items, use all in-stock items
      if (pool.length === 0 && preset.categoryFilter && preset.categoryFilter !== 'all') {
        pool = products.filter((p) => isOldPadBill || p.totalPieces >= ladiEach);
      }

      if (pool.length === 0) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'स्टॉक उपलब्ध नहीं है' : 'No In-Stock Items Found',
          message:
            lang === 'hi'
              ? 'मिक्स बॉक्स बनाने के लिए पर्याप्त स्टॉक वाले आइटम नहीं मिले।'
              : 'Could not find products with enough stock for this mix preset.',
        });
        return;
      }

      // Shuffle pool randomly using Fisher-Yates
      const shuffled = [...pool];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }

      const selectedProducts = shuffled.slice(0, Math.min(countToPick, shuffled.length));
      const updatedCart = [...cart];
      const addedIds: string[] = [];

      selectedProducts.forEach((product) => {
        addedIds.push(product.id);
        const existingIdx = updatedCart.findIndex((c) => c.productId === product.id);
        if (existingIdx > -1) {
          const item = updatedCart[existingIdx];
          const nextPieceQty = item.pieceQty + ladiEach;
          updatedCart[existingIdx] = {
            ...item,
            pieceQty: nextPieceQty,
            totalPieces: item.cartonQty * item.packSize + nextPieceQty,
            totalAmount: calculateItemTotal(
              item.cartonQty,
              nextPieceQty,
              item.cartonPrice,
              item.piecePrice
            ),
          };
        } else {
          updatedCart.push({
            productId: product.id,
            productName: product.name,
            packSize: product.packSize,
            cartonQty: 0,
            pieceQty: ladiEach,
            totalPieces: ladiEach,
            cartonPrice: product.salePriceCarton,
            piecePrice: product.salePricePiece,
            totalAmount: calculateItemTotal(
              0,
              ladiEach,
              product.salePriceCarton,
              product.salePricePiece
            ),
          });
        }
      });

      setCart(updatedCart);
      if (!cartSchemeFreeProductId && selectedProducts.length > 0) {
        setCartSchemeFreeProductId(selectedProducts[0].id);
      }
      setRecentlyAddedIds((prev) => [
        ...addedIds,
        ...prev.filter((id) => !addedIds.includes(id)),
      ]);
      setErrorMessage(null);

      const totalAddedLadi = selectedProducts.length * ladiEach;
      showToast({
        type: 'success',
        title:
          lang === 'hi'
            ? `✨ "${preset.name}" कार्ट में जुड़ गया!`
            : `✨ Applied "${preset.name}"!`,
        message:
          lang === 'hi'
            ? `${selectedProducts.length} आइटम (कुल ${totalAddedLadi} लड़ी) रैंडमली कार्ट में जोड़ दी गईं।`
            : `Randomly added ${selectedProducts.length} items (Total ${totalAddedLadi} Ladi) to cart.`,
        duration: 2400,
      });
      return;
    }

    // Fixed bundle preset
    if (preset.mode === 'fixed_bundle' && preset.fixedItems && preset.fixedItems.length > 0) {
      const updatedCart = [...cart];
      const addedIds: string[] = [];
      let addedCount = 0;
      let totalAddedLadi = 0;

      preset.fixedItems.forEach((bundleItem) => {
        const product = products.find((p) => p.id === bundleItem.productId);
        if (!product) return;
        const reqPieces = bundleItem.cartonQty * product.packSize + bundleItem.pieceQty;
        if (!isOldPadBill && product.totalPieces < reqPieces) return;

        addedCount++;
        totalAddedLadi += reqPieces;
        addedIds.push(product.id);
        const existingIdx = updatedCart.findIndex((c) => c.productId === product.id);
        if (existingIdx > -1) {
          const item = updatedCart[existingIdx];
          const nextCarton = item.cartonQty + bundleItem.cartonQty;
          const nextPiece = item.pieceQty + bundleItem.pieceQty;
          updatedCart[existingIdx] = {
            ...item,
            cartonQty: nextCarton,
            pieceQty: nextPiece,
            totalPieces: nextCarton * item.packSize + nextPiece,
            totalAmount: calculateItemTotal(
              nextCarton,
              nextPiece,
              item.cartonPrice,
              item.piecePrice
            ),
          };
        } else {
          updatedCart.push({
            productId: product.id,
            productName: product.name,
            packSize: product.packSize,
            cartonQty: bundleItem.cartonQty,
            pieceQty: bundleItem.pieceQty,
            totalPieces: bundleItem.cartonQty * product.packSize + bundleItem.pieceQty,
            cartonPrice: product.salePriceCarton,
            piecePrice: product.salePricePiece,
            totalAmount: calculateItemTotal(
              bundleItem.cartonQty,
              bundleItem.pieceQty,
              product.salePriceCarton,
              product.salePricePiece
            ),
          });
        }
      });

      if (addedCount === 0) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'प्रीसेट आइटम स्टॉक में नहीं हैं' : 'Preset Items Out of Stock',
          message:
            lang === 'hi'
              ? 'इस प्रीसेट के आइटम्स का पर्याप्त स्टॉक उपलब्ध नहीं है।'
              : 'Items in this preset do not have enough stock.',
        });
        return;
      }

      setCart(updatedCart);
      if (!cartSchemeFreeProductId && addedIds.length > 0) {
        setCartSchemeFreeProductId(addedIds[0]);
      }
      setRecentlyAddedIds((prev) => [
        ...addedIds,
        ...prev.filter((id) => !addedIds.includes(id)),
      ]);
      setErrorMessage(null);

      showToast({
        type: 'success',
        title:
          lang === 'hi'
            ? `✨ "${preset.name}" कार्ट में जुड़ गया!`
            : `✨ Applied "${preset.name}"!`,
        message:
          lang === 'hi'
            ? `${addedCount} आइटम (कुल ${totalAddedLadi} लड़ी) कार्ट में जोड़ दिए गए।`
            : `Added ${addedCount} preset items (Total ${totalAddedLadi} Ladi) to cart.`,
        duration: 2200,
      });
    }
  };

  // Save current cart as a quick Fixed Bundle Preset
  const handleSaveCurrentCartAsPreset = () => {
    if (cart.length === 0) return;
    const totalLadi = cart.reduce((acc, c) => acc + c.cartonQty * c.packSize + c.pieceQty, 0);
    const defaultName =
      lang === 'hi'
        ? `मिक्स पैक (${totalLadi} लड़ी)`
        : `Custom Mix (${totalLadi} Ladi)`;
    const presetItems: BillingPresetItem[] = cart.map((c) => ({
      productId: c.productId,
      cartonQty: c.cartonQty,
      pieceQty: c.pieceQty,
    }));

    const newPreset: BillingPreset = {
      id: generateUniqueId('preset'),
      name: newPresetName.trim() || defaultName,
      mode: 'fixed_bundle',
      fixedItems: presetItems,
      createdAt: new Date().toISOString(),
    };

    setPresets((prev) => [newPreset, ...prev]);
    setNewPresetName('');
    showToast({
      type: 'success',
      title: lang === 'hi' ? 'नया प्रीसेट सेव हो गया!' : 'Custom Preset Saved!',
      message: `"${newPreset.name}" (${cart.length} items • ${totalLadi} Ladi)`,
    });
  };

  // Live Ladi Count while creating a Preset in the Modal!
  const presetModalLiveStats = useMemo(() => {
    if (newPresetMode === 'random_mix') {
      const count = Math.max(0, parseInt(newPresetCount) || 0);
      const ladiEach = Math.max(0, parseInt(newPresetLadiEach) || 0);
      return {
        selectedItemsCount: count,
        totalLadiCount: count * ladiEach,
        categoryBreakdown:
          newPresetCategory === 'all'
            ? lang === 'hi'
              ? 'सभी कैटेगरी मिक्स'
              : 'All Categories Mix'
            : newPresetCategory,
      };
    }

    // Fixed bundle live count
    let selectedItemsCount = 0;
    let totalLadiCount = 0;
    const catMap = new Map<string, number>();

    Object.entries(selectedBundleProductIds).forEach(([prodId, qty]) => {
      if (qty > 0) {
        selectedItemsCount += 1;
        totalLadiCount += qty;
        const prod = products.find((p) => p.id === prodId);
        const cat = prod?.category || (lang === 'hi' ? 'अन्य' : 'General');
        catMap.set(cat, (catMap.get(cat) || 0) + qty);
      }
    });

    const catSummary = Array.from(catMap.entries())
      .map(([cat, ladi]) => `${cat}: ${ladi} Ladi`)
      .join(' • ');

    return {
      selectedItemsCount,
      totalLadiCount,
      categoryBreakdown: catSummary,
    };
  }, [
    newPresetMode,
    newPresetCount,
    newPresetLadiEach,
    newPresetCategory,
    selectedBundleProductIds,
    products,
    lang,
  ]);

  // Create a new Custom Preset from the Preset Modal
  const handleCreateCustomPreset = () => {
    if (!newPresetName.trim()) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'प्रीसेट का नाम लिखें' : 'Preset Name Required',
        message:
          lang === 'hi'
            ? 'कृपया प्रीसेट का नाम लिखें (जैसे: 1 Box Mix Namkeen)।'
            : 'Please enter a name for the preset (e.g. 1 Box Mix Namkeen).',
      });
      return;
    }

    if (newPresetMode === 'random_mix') {
      const count = Math.max(1, parseInt(newPresetCount) || 10);
      const ladiEach = Math.max(1, parseInt(newPresetLadiEach) || 1);
      const created: BillingPreset = {
        id: generateUniqueId('preset'),
        name: newPresetName.trim(),
        mode: 'random_mix',
        categoryFilter: newPresetCategory,
        randomItemCount: count,
        pieceQtyPerItem: ladiEach,
        createdAt: new Date().toISOString(),
      };
      setPresets((prev) => [created, ...prev]);
      setNewPresetName('');
      setIsPresetModalOpen(false);
      showToast({
        type: 'success',
        title: lang === 'hi' ? 'मिक्स प्रीसेट बन गया!' : 'Random Mix Preset Created!',
        message: `${created.name} (कुल ${count * ladiEach} लड़ी)`,
      });
      return;
    }

    // Fixed bundle creation
    const fixedItems: BillingPresetItem[] = Object.entries(selectedBundleProductIds)
      .filter(([, qty]) => qty > 0)
      .map(([productId, pieceQty]) => ({
        productId,
        cartonQty: 0,
        pieceQty,
      }));

    if (fixedItems.length === 0) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'कम से कम 1 आइटम चुनें' : 'Select at least 1 product',
        message:
          lang === 'hi'
            ? 'प्रीसेट बनाने के लिए लिस्ट से आइटम चुनें।'
            : 'Please pick products from the list to include in this preset.',
      });
      return;
    }

    const totalLadi = fixedItems.reduce((acc, it) => acc + it.pieceQty, 0);
    const created: BillingPreset = {
      id: generateUniqueId('preset'),
      name: newPresetName.trim(),
      mode: 'fixed_bundle',
      fixedItems,
      createdAt: new Date().toISOString(),
    };
    setPresets((prev) => [created, ...prev]);
    setNewPresetName('');
    setSelectedBundleProductIds({});
    setIsPresetModalOpen(false);
    showToast({
      type: 'success',
      title: lang === 'hi' ? 'फिक्स्ड प्रीसेट सेव हो गया!' : 'Fixed Bundle Preset Created!',
      message: `${created.name} (${fixedItems.length} items • कुल ${totalLadi} लड़ी)`,
    });
  };

  const handleDeletePreset = (presetId: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== presetId));
    showToast({
      type: 'warning',
      title: lang === 'hi' ? 'प्रीसेट हटाया गया' : 'Preset Removed',
      message: lang === 'hi' ? 'कस्टम प्रीसेट डिलीट कर दिया गया।' : 'Custom preset deleted.',
      duration: 1500,
    });
  };

  // Calculations: Total Billed Ladi, Category-wise Ladi Count, and Whole-Cart Scheme Free Ladi
  const totalCartBoxes = useMemo(
    () => cart.reduce((acc, item) => acc + item.cartonQty, 0),
    [cart]
  );
  const totalCartLooseLadi = useMemo(
    () => cart.reduce((acc, item) => acc + item.pieceQty, 0),
    [cart]
  );

  // Total Billed Ladi across entire cart (including boxes converted to ladi + loose ladi)
  const totalCartBilledLadi = useMemo(
    () => cart.reduce((acc, item) => acc + (item.cartonQty * item.packSize + item.pieceQty), 0),
    [cart]
  );

  // Total Ladi including Whole-Cart Scheme Free Ladi
  const totalCartOutLadi = useMemo(
    () => totalCartBilledLadi + (cartSchemeFreeQty || 0),
    [totalCartBilledLadi, cartSchemeFreeQty]
  );

  // Category-wise Ladi & Box Breakdown in Cart!
  const cartCategoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { category: string; totalLadi: number; boxes: number; looseLadi: number; itemCount: number }
    >();

    cart.forEach((item) => {
      const prod = products.find((p) => p.id === item.productId);
      const cat = prod?.category?.trim() || (lang === 'hi' ? 'अन्य (General)' : 'General');
      const itemTotalLadi = item.cartonQty * item.packSize + item.pieceQty;
      const existing = map.get(cat) || {
        category: cat,
        totalLadi: 0,
        boxes: 0,
        looseLadi: 0,
        itemCount: 0,
      };
      existing.totalLadi += itemTotalLadi;
      existing.boxes += item.cartonQty;
      existing.looseLadi += item.pieceQty;
      existing.itemCount += 1;
      map.set(cat, existing);
    });

    return Array.from(map.values());
  }, [cart, products, lang]);

  // Validation: Check if any item (plus whole-cart scheme free product if chosen) exceeds available stock
  const stockValidation = useMemo(() => {
    if (isOldPadBill) {
      return { isValid: true };
    }
    for (const item of cart) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) continue;
      const extraSchemeFree =
        cartSchemeFreeQty > 0 && cartSchemeFreeProductId === item.productId
          ? cartSchemeFreeQty
          : 0;
      const requiredPieces =
        item.cartonQty * item.packSize + item.pieceQty + extraSchemeFree;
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

    // Also check if free product is NOT in cart items
    if (
      cartSchemeFreeQty > 0 &&
      cartSchemeFreeProductId &&
      !cart.some((c) => c.productId === cartSchemeFreeProductId)
    ) {
      const freeProd = products.find((p) => p.id === cartSchemeFreeProductId);
      if (freeProd && cartSchemeFreeQty > freeProd.totalPieces) {
        const availableFormatted = formatStock(freeProd.totalPieces, freeProd.packSize, lang);
        return {
          isValid: false,
          failedItem: freeProd.name,
          requiredPieces: cartSchemeFreeQty,
          availablePieces: freeProd.totalPieces,
          availableFormatted,
        };
      }
    }

    return { isValid: true };
  }, [cart, products, lang, isOldPadBill, cartSchemeFreeQty, cartSchemeFreeProductId]);

  const subtotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.totalAmount, 0);
  }, [cart]);

  // Base total after regular discount, before Smart Settle waiver
  const baseTotalBeforeSmartWaiver = useMemo(() => {
    return Math.max(0, Math.round(subtotal - (discount || 0)));
  }, [subtotal, discount]);

  // Effective Smart Settle waiver amount (e.g., ₹3 on a ₹293 bill -> ₹290 settled)
  const effectiveSmartWaiver = useMemo(() => {
    if (!isSmartSettleEnabled) return 0;
    return Math.min(baseTotalBeforeSmartWaiver, Math.max(0, Math.round(smartSettleWaiver || 0)));
  }, [isSmartSettleEnabled, smartSettleWaiver, baseTotalBeforeSmartWaiver]);

  const grandTotal = useMemo(() => {
    return Math.max(0, baseTotalBeforeSmartWaiver - effectiveSmartWaiver);
  }, [baseTotalBeforeSmartWaiver, effectiveSmartWaiver]);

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

  // Helper to get total Ladi for a preset chip
  const getPresetTotalLadi = (preset: BillingPreset): number => {
    if (preset.mode === 'random_mix') {
      return (preset.randomItemCount || 12) * (preset.pieceQtyPerItem || 1);
    }
    return (preset.fixedItems || []).reduce((acc, it) => {
      const prod = products.find((p) => p.id === it.productId);
      const packSize = prod ? prod.packSize : 1;
      return acc + it.cartonQty * packSize + it.pieceQty;
    }, 0);
  };

  // Submit and Save Bill (Works for both Normal Bills & Old Pad Udhar Bills)
  const handleSubmitBill = () => {
    const chosenFreeProd = products.find((p) => p.id === cartSchemeFreeProductId);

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
      const isPadSmartSettled = isSmartSettleEnabled && effectiveSmartWaiver > 0;
      const finalPadPaidAmt = isPadSmartSettled ? effectivePadTotal : parsedAlreadyPaid;
      const padSmartSettleNote = isPadSmartSettled
        ? lang === 'hi'
          ? `Smart Settle: ₹${baseTotalBeforeSmartWaiver} में से ₹${effectiveSmartWaiver} छुट्टा/छूट एडजस्टमेंट • ₹${effectivePadTotal} में पूर्ण सेटल (बकाया ₹0)`
          : `Smart Settle: ₹${effectiveSmartWaiver} waiver on ₹${baseTotalBeforeSmartWaiver} • Settled at ₹${effectivePadTotal} (Due ₹0)`
        : undefined;

      const initialPayments =
        finalPadPaidAmt > 0
          ? [
              {
                id: generateUniqueId('pay'),
                billId,
                billNumber: currentBillNumber,
                customerName: customerName.trim(),
                customerPhone: customerPhone.trim() || undefined,
                amount: finalPadPaidAmt,
                paymentMethod: alreadyPaidMethod,
                notes:
                  padSmartSettleNote ||
                  (lang === 'hi'
                    ? 'पैड में पहले से जमा (Already Paid on Pad)'
                    : 'Already Paid on Old Pad'),
                date: createdIso,
                createdAt: createdIso,
              },
            ]
          : [];

      const combinedPadNotes = [padNotes.trim(), padSmartSettleNote]
        .filter(Boolean)
        .join(' • ');

      const newPadBill: Bill = {
        id: billId,
        billNumber: currentBillNumber,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        items: finalItems,
        subtotal: cart.length > 0 ? subtotal : baseTotalBeforeSmartWaiver,
        discount: cart.length > 0 ? (discount || 0) + effectiveSmartWaiver : effectiveSmartWaiver,
        totalAmount: effectivePadTotal,
        cartSchemeFreeQty: cartSchemeFreeQty > 0 ? cartSchemeFreeQty : undefined,
        cartSchemeFreeProductId:
          cartSchemeFreeQty > 0 && chosenFreeProd ? chosenFreeProd.id : undefined,
        cartSchemeFreeProductName:
          cartSchemeFreeQty > 0 && chosenFreeProd ? chosenFreeProd.name : undefined,
        paidAmount: finalPadPaidAmt,
        payments: initialPayments,
        paymentMethod: 'udhar',
        isUdharPaid: isPadSmartSettled || finalPadPaidAmt >= effectivePadTotal,
        isOldPadBill: true,
        noStockDeduction: true,
        padNotes: combinedPadNotes || undefined,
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
      setCustomRateOpenMap({});
      setSelectedBulkProductIds([]);
      setIsBulkPriceModalOpen(false);
      setCartSchemeFreeQty(0);
      setIsCartSchemeOpen(false);
      setCustomerName('');
      setCustomerPhone('');
      setDiscount(0);
      setIsSmartSettleEnabled(false);
      setSmartSettleWaiver(0);
      setCustomPadBillNo('');
      setDirectPadTotal('');
      setAlreadyPaidOnPad('');
      setPadNotes('');
      setErrorMessage(null);
      setIsCartOpen(false);
      setBillSeq(Math.floor(1000 + Math.random() * 9000));
      try {
        localStorage.removeItem(CART_DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }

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

    const billCreatedIso = dateInputToIso(padBillDate);
    const newBillId = generateUniqueId('bill');
    const finalCustomerName = customerName.trim() || 'Cash Customer';
    const totalCombinedDiscount = (discount || 0) + effectiveSmartWaiver;

    const smartSettleLedgerNote =
      isSmartSettleEnabled && effectiveSmartWaiver > 0
        ? lang === 'hi'
          ? `Smart Settle: बिल ₹${baseTotalBeforeSmartWaiver} ➔ ₹${grandTotal} जमा + ₹${effectiveSmartWaiver} छुट्टा/छूट माफ़ (पूर्ण चुकता • बकाया ₹0)`
          : `Smart Settle: Bill ₹${baseTotalBeforeSmartWaiver} ➔ ₹${grandTotal} Paid + ₹${effectiveSmartWaiver} Waiver Adjustment (Fully Paid • Due ₹0)`
        : undefined;

    // When Smart Settle is enabled, automatically mark the bill as fully paid in the ledger with a payment record reflecting the waiver
    const isBillFullyPaid = isSmartSettleEnabled ? true : paymentMethod !== 'udhar';
    const settledCollectMethod: 'cash' | 'upi' =
      paymentMethod === 'upi' ? 'upi' : 'cash';

    const newBill: Bill = {
      id: newBillId,
      billNumber: currentBillNumber,
      customerName: finalCustomerName,
      customerPhone: customerPhone.trim(),
      items: [...cart],
      subtotal,
      discount: totalCombinedDiscount,
      totalAmount: grandTotal,
      cartSchemeFreeQty: cartSchemeFreeQty > 0 ? cartSchemeFreeQty : undefined,
      cartSchemeFreeProductId:
        cartSchemeFreeQty > 0 && chosenFreeProd ? chosenFreeProd.id : undefined,
      cartSchemeFreeProductName:
        cartSchemeFreeQty > 0 && chosenFreeProd ? chosenFreeProd.name : undefined,
      paymentMethod,
      isUdharPaid: isBillFullyPaid,
      paidAmount: isBillFullyPaid ? grandTotal : 0,
      payments:
        isSmartSettleEnabled && grandTotal > 0
          ? [
              {
                id: generateUniqueId('pay'),
                billId: newBillId,
                billNumber: currentBillNumber,
                customerName: finalCustomerName,
                customerPhone: customerPhone.trim() || undefined,
                amount: grandTotal,
                paymentMethod: settledCollectMethod,
                notes: smartSettleLedgerNote,
                date: billCreatedIso,
                createdAt: billCreatedIso,
              },
            ]
          : undefined,
      padNotes: smartSettleLedgerNote,
      createdAt: billCreatedIso,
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
    setCustomRateOpenMap({});
    setSelectedBulkProductIds([]);
    setIsBulkPriceModalOpen(false);
    setCartSchemeFreeQty(0);
    setIsCartSchemeOpen(false);
    setCustomerName('');
    setCustomerPhone('');
    setDiscount(0);
    setPadBillDate(getTodayDateInput());
    setIsSmartSettleEnabled(false);
    setSmartSettleWaiver(0);
    setErrorMessage(null);
    setIsCartOpen(false);
    setBillSeq(Math.floor(1000 + Math.random() * 9000));
    try {
      localStorage.removeItem(CART_DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }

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

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowTopUpiQr(!showTopUpiQr)}
              className={`px-2.5 py-1.5 rounded-xl border transition active:scale-95 flex items-center gap-1 text-xs font-extrabold ${
                showTopUpiQr
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100'
              }`}
              title={lang === 'hi' ? 'UPI QR स्कैन पेमेंट दिखाएं' : 'Show UPI QR Scanner'}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>UPI QR</span>
            </button>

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
              {totalCartBilledLadi > 0 && (
                <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300">
                  ({totalCartBilledLadi}L{cartSchemeFreeQty > 0 ? `+${cartSchemeFreeQty}` : ''})
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Instant UPI QR Display in Top Bar when toggled */}
        {showTopUpiQr && (
          <div className="pt-1">
            <UpiQrScannerCard
              settings={settings}
              amount={grandTotal > 0 ? grandTotal : undefined}
              billNumber={currentBillNumber}
              lang={lang}
              compact
              onClose={() => setShowTopUpiQr(false)}
            />
          </div>
        )}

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

        {/* BILL DATE PICKER (Visible at Top of Billing Screen; defaults to Today) */}
        <div className="pt-1 border-t border-slate-100 dark:border-slate-700/70 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{lang === 'hi' ? 'बिल की तारीख (Bill Date):' : 'Bill Date:'}</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={padBillDate}
                onChange={(e) => setPadBillDate(e.target.value || getTodayDateInput())}
                className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
              {isNotTodayDateInput(padBillDate) && (
                <button
                  type="button"
                  onClick={() => setPadBillDate(getTodayDateInput())}
                  className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-black"
                >
                  {lang === 'hi' ? 'आज (Today)' : 'Today'}
                </button>
              )}
            </div>
          </div>

          {isNotTodayDateInput(padBillDate) && (
            <div className="px-2.5 py-1 rounded-lg bg-amber-100/90 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-black flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>
                Bill Date: {formatShortDisplayDate(padBillDate)} (Not Today)
              </span>
            </div>
          )}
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
              <CustomerNameAutocomplete
                value={customerName}
                onChange={(val) => {
                  setCustomerName(val);
                  setErrorMessage(null);
                }}
                onSelectCustomer={(cust) => {
                  setCustomerName(cust.name);
                  if (cust.phone && !customerPhone.trim()) {
                    setCustomerPhone(cust.phone);
                  }
                  setErrorMessage(null);
                }}
                placeholder={
                  lang === 'hi' ? 'ग्राहक का नाम (ज़रूरी) *' : 'Customer Name (Required) *'
                }
                lang={lang}
                bills={bills}
                iconClassName="w-3.5 h-3.5 text-amber-600 dark:text-amber-400"
                inputClassName="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl pl-8 pr-6 py-2 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-600"
              />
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
                      ? `नीचे लिस्ट से ${cart.length} सामान (${totalCartBilledLadi} लड़ी) चुने गए हैं (स्टॉक नहीं कटेगा)`
                      : `${cart.length} items (${totalCartBilledLadi} Ladi) selected from list below (No stock cut)`}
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

      {/* Product Catalog / Quick Presets & Quick Add to Cart Search */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 shadow-2xs space-y-2.5">
        {isOldPadBill && (
          <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800/60">
            {lang === 'hi'
              ? '💡 अगर पैड बिल में आइटम के नाम भी जोड़ने हैं तो नीचे से चुनें (0 स्टॉक वाला सामान भी जुड़ जाएगा और स्टॉक नहीं घटेगा):'
              : '💡 Optional: Pick products below if you want item names on the Pad Bill (0-stock items allowed, stock will not decrease):'}
          </div>
        )}

        {/* Quick Mix & Custom Presets Bar (1-Tap Mix Namkeen Box & Custom Bundles) */}
        <div className="bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/80 rounded-xl p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-violet-800 dark:text-violet-300 flex items-center gap-1">
              <Shuffle className="w-3 h-3 text-violet-600 dark:text-violet-400" />
              <span>
                {lang === 'hi'
                  ? '1-Click मिक्स बॉक्स / कस्टम प्रीसेट (Presets)'
                  : '1-Click Mix Box & Custom Presets'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setIsPresetModalOpen(true)}
              className="px-2 py-0.5 rounded-md bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-extrabold flex items-center gap-1 transition active:scale-95"
            >
              <Plus className="w-3 h-3" />
              <span>{lang === 'hi' ? 'नया प्रीसेट' : 'New Preset'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {presets.map((preset) => {
              const presetTotalLadi = getPresetTotalLadi(preset);
              return (
                <div
                  key={preset.id}
                  className="inline-flex items-center rounded-lg bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700/80 shadow-2xs shrink-0 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    className="px-2.5 py-1.5 text-[11px] font-extrabold text-violet-900 dark:text-violet-200 hover:bg-violet-100/60 dark:hover:bg-violet-900/40 flex items-center gap-1.5 transition active:scale-95"
                  >
                    {preset.mode === 'random_mix' ? (
                      <Shuffle className="w-3 h-3 text-violet-600 dark:text-violet-400 shrink-0" />
                    ) : (
                      <Layers className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                    <span>{preset.name}</span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 font-black">
                      {presetTotalLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                    </span>
                  </button>
                  {presets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeletePreset(preset.id)}
                      title={lang === 'hi' ? 'प्रीसेट हटाएं' : 'Delete preset'}
                      className="px-1.5 py-1.5 text-slate-400 hover:text-rose-600 border-l border-violet-100 dark:border-slate-800 transition"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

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

        {/* Full-Page Product Catalogue Option (Replaced inline carousel with Full-Page Catalogue launcher) */}
        {products.length > 0 && (
          <div
            onClick={() => {
              setCatalogueInitialProduct(null);
              setIsCataloguePageOpen(true);
            }}
            className="bg-gradient-to-r from-emerald-600 via-teal-600 to-slate-900 rounded-xl p-3 text-white shadow-sm cursor-pointer hover:opacity-95 active:scale-[0.99] transition flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <LayoutGrid className="w-5 h-5 text-emerald-200" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs sm:text-sm font-black text-white">
                    {lang === 'hi'
                      ? 'प्रोडक्ट कैटलॉग (Product Catalogue)'
                      : 'Product Catalogue (Full Page)'}
                  </span>
                  <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-white text-[9px] font-black">
                    {products.length} {lang === 'hi' ? 'प्रोडक्ट्स' : 'Items'}
                  </span>
                </div>
                <p className="text-[10px] text-emerald-100 font-semibold truncate mt-0.5">
                  {lang === 'hi'
                    ? 'फुल पेज में फोटो देखें (Grid / List), स्लाइड करें व कार्ट में जोड़ें'
                    : 'Browse photos in Grid/List view, slide products & add to cart'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {totalCartBilledLadi > 0 && (
                <div className="hidden sm:block bg-black/30 border border-white/15 rounded-lg px-2 py-1 text-right">
                  <span className="text-[9px] font-bold text-emerald-200 block leading-none">
                    {totalCartBilledLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                  </span>
                  <span className="text-[11px] font-black text-white">
                    ₹{subtotal.toLocaleString('en-IN')}
                  </span>
                </div>
              )}
              <span className="px-3 py-1.5 rounded-xl bg-white text-emerald-900 text-[11px] font-black flex items-center gap-1 shadow-xs">
                <span>{lang === 'hi' ? 'खोलें' : 'Open'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        )}

        {/* Products Quick List (Recently added items automatically float to the top!) */}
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
              const isRecent = recentlyAddedIds[0] === product.id;
              const isInRecentList = recentlyAddedIds.includes(product.id);
              const { cartons, loosePieces } = decomposePieces(
                product.totalPieces,
                product.packSize
              );
              const isOutOfStock = product.totalPieces <= 0;
              const disableAddButton = isOutOfStock && !isOldPadBill;
              const prodImgs = getProductImages(product);
              const rowSlideIdx =
                prodImgs.length > 0
                  ? (productSlideMap[product.id] || 0) % prodImgs.length
                  : 0;

              return (
                <div
                  key={product.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition ${
                    isInCart
                      ? isOldPadBill
                        ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-400 dark:border-amber-700'
                        : 'bg-emerald-50/50 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700'
                      : 'bg-slate-50 dark:bg-slate-900/80 hover:bg-slate-100/80 dark:hover:bg-slate-900 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {/* Product Photo Thumbnail in Billing (Click to open Full-Page Catalogue Product View with Ladi price & Slide) */}
                  {prodImgs.length > 0 ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCatalogueInitialProduct(product);
                        setIsCataloguePageOpen(true);
                      }}
                      className="w-12 h-12 rounded-xl overflow-hidden border-2 border-emerald-400 dark:border-emerald-600 bg-white shrink-0 relative group shadow-2xs"
                      title={
                        lang === 'hi'
                          ? 'फुल व्यू में देखने व कार्ट में जोड़ने के लिए क्लिक करें'
                          : 'Tap to open full product view with Add-to-Cart'
                      }
                    >
                      <img
                        src={prodImgs[rowSlideIdx]}
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                      {prodImgs.length > 1 && (
                        <span className="absolute top-0.5 left-0.5 px-1 rounded bg-emerald-600 text-white text-[8px] font-black leading-tight">
                          {rowSlideIdx + 1}/{prodImgs.length}
                        </span>
                      )}
                      <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded bg-black/65 text-white flex items-center justify-center">
                        <ZoomIn className="w-2.5 h-2.5" />
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCatalogueInitialProduct(product);
                        setIsCataloguePageOpen(true);
                      }}
                      className="w-12 h-12 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 shrink-0 hover:border-emerald-400 transition"
                    >
                      <Package className="w-4 h-4" />
                    </button>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h5 className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {product.name}
                      </h5>
                      {isInRecentList && (
                        <span
                          className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded flex items-center gap-0.5 ${
                            isRecent
                              ? 'bg-blue-600 text-white'
                              : 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          <Clock className="w-2.5 h-2.5" />
                          <span>{lang === 'hi' ? 'हाल ही में जोड़ा' : 'Recent'}</span>
                        </span>
                      )}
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

                  {/* Quick Inline Controls if item is already in cart, or single Add button */}
                  {cartItem ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (cartItem.pieceQty > 1 || cartItem.cartonQty > 0) {
                            handleUpdateItemQty(
                              product.id,
                              cartItem.cartonQty,
                              Math.max(0, cartItem.pieceQty - 1)
                            );
                          } else {
                            handleRemoveFromCart(product.id);
                          }
                        }}
                        className="w-7 h-8 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 font-black text-slate-700 dark:text-slate-200 flex items-center justify-center text-xs active:scale-95"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        disabled={disableAddButton}
                        onClick={() => handleAddToCart(product)}
                        className={`px-2.5 py-2 rounded-xl font-bold text-xs flex items-center gap-1 shrink-0 transition active:scale-95 ${
                          isOldPadBill
                            ? 'bg-amber-600 text-white shadow-2xs'
                            : 'bg-emerald-600 text-white shadow-2xs'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{lang === 'hi' ? 'और जोड़ें' : 'Add +1'}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={disableAddButton}
                      onClick={() => handleAddToCart(product)}
                      className={`px-3 py-2 rounded-xl font-bold text-xs flex items-center gap-1 shrink-0 transition active:scale-95 ${
                        disableAddButton
                          ? 'bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                          : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-white hover:border-emerald-500'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{lang === 'hi' ? 'जोड़ें' : 'Add'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal for Creating Custom Mix Box / Fixed Bundle Preset with LIVE Total Ladi Counter! */}
      <AnimatePresence>
        {isPresetModalOpen && (
          <div
            onClick={() => setIsPresetModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[88vh]"
            >
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-violet-50/60 dark:bg-violet-950/30">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center">
                    <Shuffle className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900 dark:text-white">
                      {lang === 'hi'
                        ? 'नया कस्टम मिक्स / प्रीसेट बनाएं'
                        : 'Create Custom Mix / Preset'}
                    </h3>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                      {lang === 'hi'
                        ? '1 क्लिक में मिक्स नमकीन बॉक्स या फिक्स पैक कार्ट में जोड़ें'
                        : 'Add a mix box or fixed bundle to cart in 1 click'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPresetModalOpen(false)}
                  className="p-1.5 rounded-full bg-white dark:bg-slate-800 text-slate-500 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* LIVE LADI COUNT BANNER inside Preset Creation Modal */}
              <div className="px-4 py-2.5 bg-violet-600 text-white flex items-center justify-between gap-2 shadow-2xs shrink-0">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-violet-200 block">
                    {lang === 'hi' ? 'प्रीसेट में कुल लड़ी (Total Ladi Count)' : 'Preset Total Ladi'}
                  </span>
                  <span className="text-xs font-extrabold text-white/95">
                    {presetModalLiveStats.selectedItemsCount}{' '}
                    {lang === 'hi' ? 'आइटम चुने गए' : 'Items Selected'}
                    {presetModalLiveStats.categoryBreakdown
                      ? ` • ${presetModalLiveStats.categoryBreakdown}`
                      : ''}
                  </span>
                </div>
                <div className="px-3 py-1 rounded-xl bg-white text-violet-900 font-black text-sm shrink-0 shadow-2xs">
                  {presetModalLiveStats.totalLadiCount} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                </div>
              </div>

              <div className="p-4 overflow-y-auto space-y-3 flex-1">
                {/* Preset Name */}
                <div>
                  <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 block mb-1">
                    {lang === 'hi' ? 'प्रीसेट का नाम *' : 'Preset Name *'}
                  </label>
                  <input
                    type="text"
                    placeholder={
                      lang === 'hi'
                        ? 'जैसे: 1 Box Mix Namkeen (20 लड़ी)'
                        : 'e.g. 1 Box Mix Namkeen (20 Ladi)'
                    }
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                  />
                </div>

                {/* Preset Type Switcher */}
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setNewPresetMode('random_mix')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition ${
                      newPresetMode === 'random_mix'
                        ? 'bg-violet-600 text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'रैंडम मिक्स (1-1 लड़ी)' : 'Random Mix Box'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewPresetMode('fixed_bundle')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition ${
                      newPresetMode === 'fixed_bundle'
                        ? 'bg-violet-600 text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'फिक्स आइटम चुनें' : 'Pick Fixed Items'}</span>
                  </button>
                </div>

                {newPresetMode === 'random_mix' ? (
                  <div className="space-y-3 bg-violet-50/50 dark:bg-violet-950/20 border border-violet-200 dark:border-violet-800/60 rounded-xl p-3">
                    <div>
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 block mb-1">
                        {lang === 'hi'
                          ? 'किस कैटेगरी से मिक्स करना है?'
                          : 'Which Category to Mix From?'}
                      </label>
                      <select
                        value={newPresetCategory}
                        onChange={(e) => setNewPresetCategory(e.target.value)}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                      >
                        <option value="all">
                          {lang === 'hi' ? 'सभी सामान (All Products)' : 'All Products'}
                        </option>
                        {categories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 block mb-1">
                          {lang === 'hi'
                            ? 'कितने अलग आइटम? (Count)'
                            : 'How many random items?'}
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="100"
                          value={newPresetCount}
                          onChange={(e) => setNewPresetCount(e.target.value)}
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-black text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 block mb-1">
                          {lang === 'hi' ? 'हर आइटम की कितनी लड़ी?' : 'Ladi per item'}
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="50"
                          value={newPresetLadiEach}
                          onChange={(e) => setNewPresetLadiEach(e.target.value)}
                          className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-black text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-800 flex items-center justify-between text-xs font-black">
                      <span className="text-slate-600 dark:text-slate-300">
                        {lang === 'hi' ? 'कुल लड़ी बनेंगी:' : 'Total Ladi in Preset:'}
                      </span>
                      <span className="text-violet-700 dark:text-violet-300 text-sm">
                        {presetModalLiveStats.totalLadiCount} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                        {lang === 'hi'
                          ? 'आइटम चुनें और लड़ी संख्या भरें:'
                          : 'Select Products & Ladi Qty:'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const allMap: Record<string, number> = {};
                            products.forEach((p) => {
                              allMap[p.id] = 1;
                            });
                            setSelectedBundleProductIds(allMap);
                          }}
                          className="text-[10px] font-extrabold text-violet-600 dark:text-violet-400 hover:underline"
                        >
                          {lang === 'hi' ? 'सबकी 1-1 लड़ी चुनें' : 'Select 1 Ladi All'}
                        </button>
                        {presetModalLiveStats.totalLadiCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedBundleProductIds({})}
                            className="text-[10px] font-extrabold text-rose-600 hover:underline"
                          >
                            {lang === 'hi' ? 'रीसेट' : 'Clear'}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1 border border-slate-200 dark:border-slate-800 rounded-xl p-2">
                      {products.map((p) => {
                        const qty = selectedBundleProductIds[p.id] || 0;
                        const isSelected = qty > 0;
                        return (
                          <div
                            key={p.id}
                            className={`p-2 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                              isSelected
                                ? 'bg-violet-50/70 dark:bg-violet-950/40 border-violet-400'
                                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedBundleProductIds((prev) => ({
                                  ...prev,
                                  [p.id]: isSelected ? 0 : 1,
                                }))
                              }
                              className="flex items-center gap-2 min-w-0 flex-1 text-left"
                            >
                              <div
                                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                  isSelected
                                    ? 'bg-violet-600 border-violet-600 text-white'
                                    : 'border-slate-400'
                                }`}
                              >
                                {isSelected && <Check className="w-3 h-3" />}
                              </div>
                              <div className="min-w-0">
                                <span className="font-bold text-slate-800 dark:text-slate-100 truncate block">
                                  {p.name}
                                </span>
                                <span className="text-[9px] text-slate-500 dark:text-slate-400 font-semibold">
                                  {p.category} • ₹{p.salePricePiece}/Ladi
                                </span>
                              </div>
                            </button>

                            {isSelected && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedBundleProductIds((prev) => ({
                                      ...prev,
                                      [p.id]: Math.max(0, qty - 1),
                                    }))
                                  }
                                  className="w-6 h-6 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-black text-xs flex items-center justify-center"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  value={qty}
                                  onChange={(e) =>
                                    setSelectedBundleProductIds((prev) => ({
                                      ...prev,
                                      [p.id]: Math.max(0, parseInt(e.target.value) || 0),
                                    }))
                                  }
                                  className="w-11 bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700 rounded px-1 py-0.5 text-center font-black text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedBundleProductIds((prev) => ({
                                      ...prev,
                                      [p.id]: qty + 1,
                                    }))
                                  }
                                  className="w-6 h-6 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-black text-xs flex items-center justify-center"
                                >
                                  +
                                </button>
                                <span className="text-[10px] font-bold text-slate-500">Ladi</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                  {lang === 'hi' ? 'कुल लड़ी:' : 'Total:'}{' '}
                  <span className="text-violet-600 dark:text-violet-400 font-black">
                    {presetModalLiveStats.totalLadiCount} Ladi
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPresetModalOpen(false)}
                    className="px-3 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200/60"
                  >
                    {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateCustomPreset}
                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black shadow-sm transition active:scale-95"
                  >
                    {lang === 'hi'
                      ? `प्रीसेट सेव करें (${presetModalLiveStats.totalLadiCount} लड़ी)`
                      : `Save Preset (${presetModalLiveStats.totalLadiCount} Ladi)`}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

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
                          {lang === 'hi'
                            ? `कुल ${totalCartBilledLadi} लड़ी${
                                cartSchemeFreeQty > 0 ? ` (+${cartSchemeFreeQty} फ्री)` : ''
                              } • ${cart.length} आइटम`
                            : `Total ${totalCartBilledLadi} Ladi${
                                cartSchemeFreeQty > 0 ? ` (+${cartSchemeFreeQty} Free)` : ''
                              } • ${cart.length} Items`}
                        </div>
                        <div className="text-[10px] text-white/85 font-semibold truncate">
                          {cartCategoryBreakdown
                            .map((c) => `${c.category}: ${c.totalLadi}L`)
                            .join(' • ')}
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

            {/* Full-Page Bill Cart View (No Pop-up / Bottom Sheet) */}
            <AnimatePresence>
              {isCartOpen && (
                <motion.div
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="fixed inset-0 z-50 w-full h-full bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                >
                  <div className="w-full max-w-3xl mx-auto h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
                    {/* Full-Page Cart Header */}
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setIsCartOpen(false)}
                          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition flex items-center justify-center active:scale-95"
                          title={lang === 'hi' ? 'वापस बिलिंग लिस्ट पर जाएं' : 'Back to Billing List'}
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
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
                                ? 'पैड उधार बिल कार्ट'
                                : 'Old Pad Bill Cart'
                              : lang === 'hi'
                              ? 'बिल कार्ट (Bill Cart)'
                              : 'Bill Cart'}
                          </h3>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                            {cart.length} {lang === 'hi' ? 'आइटम' : 'Items'} •{' '}
                            <strong className="text-emerald-700 dark:text-emerald-400">
                              {lang === 'hi'
                                ? `कुल ${totalCartBilledLadi} लड़ी`
                                : `Total ${totalCartBilledLadi} Ladi`}
                              {cartSchemeFreeQty > 0
                                ? ` (+${cartSchemeFreeQty} Free = ${totalCartOutLadi} Ladi)`
                                : ''}
                            </strong>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {cart.length > 0 && (
                          <button
                            type="button"
                            onClick={handleSaveCurrentCartAsPreset}
                            className="px-2 py-1 rounded-lg bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 hover:bg-violet-100 text-[10px] font-extrabold transition flex items-center gap-1"
                            title={
                              lang === 'hi'
                                ? 'इस कार्ट को प्रीसेट के रूप में सेव करें'
                                : 'Save current cart as a 1-click preset'
                            }
                          >
                            <Layers className="w-3 h-3" />
                            <span>{lang === 'hi' ? 'प्रीसेट सेव' : 'Save Preset'}</span>
                          </button>
                        )}
                        {cart.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCart([]);
                              setCustomRateOpenMap({});
                              setSelectedBulkProductIds([]);
                              setIsBulkPriceModalOpen(false);
                              setIsSmartSettleEnabled(false);
                              setSmartSettleWaiver(0);
                              setCartSchemeFreeQty(0);
                              setIsCartSchemeOpen(false);
                              try {
                                localStorage.removeItem(CART_DRAFT_STORAGE_KEY);
                              } catch {
                                // ignore
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-[11px] font-bold transition"
                          >
                            {lang === 'hi' ? 'साफ़ करें' : 'Clear'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsCartOpen(false)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 text-[11px] font-extrabold transition flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{lang === 'hi' ? 'और जोड़ें' : 'Add Items'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Top Bill Date Picker Bar inside Full-Page Cart View */}
                    <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 shrink-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>{lang === 'hi' ? 'बिल की तारीख (Bill Date):' : 'Bill Date:'}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            value={padBillDate}
                            onChange={(e) => setPadBillDate(e.target.value || getTodayDateInput())}
                            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-0.5 text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                          />
                          {isNotTodayDateInput(padBillDate) && (
                            <button
                              type="button"
                              onClick={() => setPadBillDate(getTodayDateInput())}
                              className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[10px] font-black"
                            >
                              {lang === 'hi' ? 'आज' : 'Today'}
                            </button>
                          )}
                        </div>
                      </div>
                      {isNotTodayDateInput(padBillDate) && (
                        <div className="px-2.5 py-1 rounded-lg bg-amber-100/90 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[10px] font-black flex items-center gap-1.5">
                          <Calendar className="w-3 h-3 text-amber-700 dark:text-amber-400 shrink-0" />
                          <span>
                            Bill Date: {formatShortDisplayDate(padBillDate)} (Not Today)
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Total Ladi & Category-wise Ladi Breakdown Bar + Quick Select All / Clear for Bulk Price Edit */}
                    {cart.length > 0 && (
                      <div className="px-3.5 py-2 bg-emerald-50/80 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/70 shrink-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-extrabold text-slate-700 dark:text-slate-200">
                            {lang === 'hi' ? '📦 कार्ट में कुल लड़ी:' : '📦 Total Cart Ladi:'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-lg border border-emerald-300 dark:border-emerald-700">
                              {totalCartBoxes > 0 ? `${totalCartBoxes} Box + ` : ''}
                              {totalCartLooseLadi} Ladi = {totalCartBilledLadi}{' '}
                              {lang === 'hi' ? 'लड़ी (बिल)' : 'Ladi (Billed)'}
                            </span>
                            {cartSchemeFreeQty > 0 && (
                              <span className="font-black text-[11px] text-orange-800 dark:text-orange-300 bg-orange-100 dark:bg-orange-950 px-2 py-0.5 rounded-lg border border-orange-300 dark:border-orange-700">
                                +{cartSchemeFreeQty} Free = {totalCartOutLadi}{' '}
                                {lang === 'hi' ? 'कुल लड़ी' : 'Total'}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Category-wise Ladi Chips + Multi-Select Quick Controls */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 flex-1 min-w-0">
                            {cartCategoryBreakdown.map((catInfo) => {
                              const catIds = cart
                                .filter((it) => getCartItemCategory(it.productId) === catInfo.category)
                                .map((it) => it.productId);
                              const isCatSelected =
                                catIds.length > 0 &&
                                catIds.every((id) => selectedBulkProductIds.includes(id));

                              return (
                                <button
                                  key={catInfo.category}
                                  type="button"
                                  onClick={() => handleSelectBulkByCategory(catInfo.category)}
                                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 transition ${
                                    isCatSelected
                                      ? 'bg-indigo-600 text-white border-indigo-600'
                                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                                  }`}
                                  title={
                                    lang === 'hi'
                                      ? 'इस कैटेगरी के सभी आइटम चुनें'
                                      : 'Select all items in this category'
                                  }
                                >
                                  {isCatSelected ? '✓ ' : '🏷️ '}
                                  {catInfo.category}:{' '}
                                  <strong
                                    className={
                                      isCatSelected
                                        ? 'text-white'
                                        : 'text-emerald-700 dark:text-emerald-400'
                                    }
                                  >
                                    {catInfo.totalLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                                  </strong>{' '}
                                  <span
                                    className={isCatSelected ? 'text-indigo-100' : 'text-slate-400'}
                                  >
                                    ({catInfo.itemCount})
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (selectedBulkProductIds.length === cart.length) {
                                  handleClearBulkSelection();
                                } else {
                                  handleSelectAllBulkProducts();
                                }
                              }}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-black border transition ${
                                selectedBulkProductIds.length === cart.length && cart.length > 0
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 hover:bg-indigo-50'
                              }`}
                            >
                              {selectedBulkProductIds.length === cart.length && cart.length > 0
                                ? lang === 'hi'
                                  ? 'चयन हटाएं'
                                  : 'Clear All'
                                : lang === 'hi'
                                ? '☑️ सब चुनें'
                                : '☑️ Select All'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Scrollable Cart Body */}
                    <div className="p-3.5 overflow-y-auto flex-1 space-y-3 relative">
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
                          {/* Cart Items List with Always-Visible Checkbox next to each item */}
                          <div className="space-y-2">
                            {cart.map((item) => {
                              const product = products.find((p) => p.id === item.productId);
                              const availablePieces = product ? product.totalPieces : 0;
                              const extraFreeForThisItem =
                                cartSchemeFreeQty > 0 && cartSchemeFreeProductId === item.productId
                                  ? cartSchemeFreeQty
                                  : 0;
                              const itemTotalLadi =
                                item.cartonQty * item.packSize + item.pieceQty;
                              const totalOutForThisItem = itemTotalLadi + extraFreeForThisItem;
                              const isExceeded =
                                !isOldPadBill && totalOutForThisItem > availablePieces;

                              const isCustomRateProduct =
                                product &&
                                (item.cartonPrice !== product.salePriceCarton ||
                                  item.piecePrice !== product.salePricePiece);
                              const isCustomRateOpen =
                                Boolean(customRateOpenMap[item.productId]) ||
                                Boolean(isCustomRateProduct);
                              const isBulkSelected = selectedBulkProductIds.includes(item.productId);

                              return (
                                <div
                                  key={item.productId}
                                  className={`rounded-xl border p-2.5 transition ${
                                    isExceeded
                                      ? 'border-rose-400 bg-rose-50/40 dark:bg-rose-950/30'
                                      : isBulkSelected
                                      ? 'border-2 border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                      {/* Always-Visible Checkbox Next to Each Item for Bulk Price Edit */}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleBulkSelectProduct(item.productId)
                                        }
                                        className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition ${
                                          isBulkSelected
                                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-2xs'
                                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-transparent hover:border-indigo-400'
                                        }`}
                                        title={
                                          lang === 'hi'
                                            ? 'एक साथ रेट बदलने के लिए चुनें'
                                            : 'Select item for Bulk Price Edit'
                                        }
                                      >
                                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                                      </button>

                                      {product?.image && (
                                        <button
                                          type="button"
                                          onClick={() => setViewerProduct(product)}
                                          className="w-10 h-10 rounded-lg overflow-hidden border border-emerald-400 dark:border-emerald-600 bg-white shrink-0 relative group shadow-2xs"
                                          title={
                                            lang === 'hi'
                                              ? 'फोटो बड़ी करें'
                                              : 'View Product Photo'
                                          }
                                        >
                                          <img
                                            src={product.image}
                                            alt={item.productName}
                                            className="w-full h-full object-cover"
                                          />
                                        </button>
                                      )}
                                      <div
                                        onClick={() =>
                                          handleToggleBulkSelectProduct(item.productId)
                                        }
                                        className="min-w-0 flex-1 cursor-pointer select-none"
                                      >
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <h4 className="font-extrabold text-xs text-slate-900 dark:text-white truncate">
                                            {item.productName}
                                          </h4>
                                          {product?.category && (
                                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                              {product.category}
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                                            1 Box = {item.packSize} Ladi •{' '}
                                            <strong className="text-emerald-700 dark:text-emerald-400">
                                              {itemTotalLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                                            </strong>{' '}
                                            •{' '}
                                            <strong className="text-slate-900 dark:text-white">
                                              ₹{item.totalAmount.toLocaleString('en-IN')}
                                            </strong>
                                          </span>
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                      {/* Optional Custom Rate Button (Default hidden, only opens on tap) */}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCustomRateOpenMap((prev) => ({
                                            ...prev,
                                            [item.productId]: !isCustomRateOpen,
                                          }))
                                        }
                                        className={`px-2 py-1 rounded-lg text-[10px] font-extrabold flex items-center gap-1 border transition ${
                                          isCustomRateOpen || isCustomRateProduct
                                            ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-blue-300'
                                        }`}
                                      >
                                        <Tag className="w-3 h-3" />
                                        <span>
                                          {isCustomRateProduct
                                            ? lang === 'hi'
                                              ? 'कस्टम रेट'
                                              : 'Custom'
                                            : lang === 'hi'
                                            ? 'रेट बदलें'
                                            : 'Rate'}
                                        </span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleRemoveFromCart(item.productId)}
                                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Compact Box & Ladi Steppers */}
                                  <div className="mt-2 grid grid-cols-2 gap-2">
                                    {/* Box Qty */}
                                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-1.5">
                                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1 px-0.5">
                                        <span>Box</span>
                                        <span
                                          className={
                                            product && item.cartonPrice !== product.salePriceCarton
                                              ? 'text-blue-600 dark:text-blue-400 font-black'
                                              : ''
                                          }
                                        >
                                          ₹{item.cartonPrice}
                                        </span>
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
                                        <span
                                          className={
                                            product && item.piecePrice !== product.salePricePiece
                                              ? 'text-blue-600 dark:text-blue-400 font-black'
                                              : ''
                                          }
                                        >
                                          ₹{item.piecePrice}
                                        </span>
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

                                  {/* Expandable Panel: Custom Price for Box and Ladi (Hidden by default!) */}
                                  {isCustomRateOpen && (
                                    <div className="mt-2 p-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 space-y-1.5">
                                      <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-black text-blue-800 dark:text-blue-300">
                                          {lang === 'hi'
                                            ? '🏷️ इस बिल के लिए कस्टम रेट (Box / Ladi)'
                                            : '🏷️ Custom Rate for this Customer'}
                                        </span>
                                        {product && isCustomRateProduct && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleUpdateCartItem(item.productId, {
                                                cartonPrice: product.salePriceCarton,
                                                piecePrice: product.salePricePiece,
                                              })
                                            }
                                            className="text-[9px] font-extrabold text-blue-700 dark:text-blue-300 flex items-center gap-0.5 hover:underline"
                                          >
                                            <RotateCcw className="w-2.5 h-2.5" />
                                            <span>
                                              {lang === 'hi' ? 'डिफ़ॉल्ट रेट' : 'Reset Default'}
                                            </span>
                                          </button>
                                        )}
                                      </div>

                                      <div className="grid grid-cols-2 gap-2">
                                        <div>
                                          <label className="text-[9px] font-bold text-slate-600 dark:text-slate-400 block mb-0.5">
                                            {lang === 'hi' ? 'बॉक्स रेट (₹/Box)' : 'Box Price (₹)'}
                                          </label>
                                          <input
                                            type="number"
                                            min="0"
                                            value={item.cartonPrice === 0 ? '' : item.cartonPrice}
                                            onChange={(e) =>
                                              handleUpdateCartItem(item.productId, {
                                                cartonPrice: parseFloat(e.target.value) || 0,
                                              })
                                            }
                                            className="w-full bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-lg px-2 py-1 text-xs font-black text-slate-900 dark:text-white focus:outline-none"
                                          />
                                        </div>
                                        <div>
                                          <label className="text-[9px] font-bold text-slate-600 dark:text-slate-400 block mb-0.5">
                                            {lang === 'hi' ? 'लड़ी रेट (₹/Ladi)' : 'Ladi Price (₹)'}
                                          </label>
                                          <input
                                            type="number"
                                            min="0"
                                            value={item.piecePrice === 0 ? '' : item.piecePrice}
                                            onChange={(e) =>
                                              handleUpdateCartItem(item.productId, {
                                                piecePrice: parseFloat(e.target.value) || 0,
                                              })
                                            }
                                            className="w-full bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-lg px-2 py-1 text-xs font-black text-slate-900 dark:text-white focus:outline-none"
                                          />
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  {isExceeded && (
                                    <div className="mt-1.5 text-[10px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        {lang === 'hi'
                                          ? `स्टॉक केवल ${availablePieces} लड़ी उपलब्ध है (चाहिए: ${totalOutForThisItem} लड़ी)।`
                                          : `Only ${availablePieces} ladi available in stock (Need: ${totalOutForThisItem}).`}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* WHOLE-CART SCHEME SECTION (Applies to entire cart, e.g., 20 Ladi par 1 Ladi Free -> Billed 20, Gets 21!) */}
                          <div className="rounded-xl border border-orange-200 dark:border-orange-800/80 bg-orange-50/50 dark:bg-orange-950/25 p-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setIsCartSchemeOpen(!isCartSchemeOpen)}
                                className="flex items-center gap-2 text-left flex-1 min-w-0"
                              >
                                <div className="w-7 h-7 rounded-lg bg-orange-500 text-white flex items-center justify-center shrink-0">
                                  <Gift className="w-3.5 h-3.5" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                                    <span>
                                      {lang === 'hi'
                                        ? 'पूरी कार्ट पर स्कीम / फ्री लड़ी'
                                        : 'Whole Cart Scheme / Free Ladi'}
                                    </span>
                                    {cartSchemeFreeQty > 0 && (
                                      <span className="px-1.5 py-0.2 rounded bg-orange-600 text-white text-[10px] font-black">
                                        +{cartSchemeFreeQty} FREE
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10px] text-orange-800 dark:text-orange-300 font-semibold truncate">
                                    {cartSchemeFreeQty > 0
                                      ? lang === 'hi'
                                        ? `बिलिंग: ${totalCartBilledLadi} लड़ी • ग्राहक को मिलेंगी: ${totalCartOutLadi} लड़ी`
                                        : `Billed: ${totalCartBilledLadi} Ladi • Customer Gets: ${totalCartOutLadi} Ladi`
                                      : lang === 'hi'
                                      ? `जैसे 20 लड़ी पर 1 लड़ी फ्री (अभी कार्ट में ${totalCartBilledLadi} लड़ी हैं)`
                                      : `e.g. 1 Ladi Free on 20 Ladi (Cart has ${totalCartBilledLadi} Ladi)`}
                                  </p>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => setIsCartSchemeOpen(!isCartSchemeOpen)}
                                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700 text-[10px] font-extrabold text-orange-700 dark:text-orange-300 shrink-0"
                              >
                                {isCartSchemeOpen
                                  ? lang === 'hi'
                                    ? 'बंद करें'
                                    : 'Hide'
                                  : cartSchemeFreeQty > 0
                                  ? lang === 'hi'
                                    ? 'बदलें'
                                    : 'Edit'
                                  : lang === 'hi'
                                  ? '+ स्कीम लगाएं'
                                  : '+ Add Scheme'}
                              </button>
                            </div>

                            {(isCartSchemeOpen || cartSchemeFreeQty > 0) && (
                              <div className="pt-2 border-t border-orange-200/80 dark:border-orange-800/60 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                                    {lang === 'hi'
                                      ? 'फ्री लड़ी संख्या (बिल में ₹0):'
                                      : 'Free Ladi Qty (₹0 on Bill):'}
                                  </span>

                                  <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700 rounded-lg p-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCartSchemeFreeQty(Math.max(0, cartSchemeFreeQty - 1))
                                      }
                                      className="w-6 h-6 rounded bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-300 font-black text-xs flex items-center justify-center"
                                    >
                                      -
                                    </button>
                                    <input
                                      type="number"
                                      min="0"
                                      value={cartSchemeFreeQty === 0 ? '' : cartSchemeFreeQty}
                                      placeholder="0"
                                      onChange={(e) =>
                                        setCartSchemeFreeQty(
                                          Math.max(0, parseInt(e.target.value) || 0)
                                        )
                                      }
                                      className="w-11 text-center font-black text-xs bg-transparent text-orange-800 dark:text-orange-200 focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setCartSchemeFreeQty(cartSchemeFreeQty + 1)}
                                      className="w-6 h-6 rounded bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-300 font-black text-xs flex items-center justify-center"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>

                                {/* Quick 1-Tap Cart Scheme Calculators */}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const autoFree = Math.max(
                                        1,
                                        Math.floor(totalCartBilledLadi / 20)
                                      );
                                      setCartSchemeFreeQty(autoFree);
                                    }}
                                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700 text-[10px] font-extrabold text-orange-800 dark:text-orange-300 hover:bg-orange-100 transition"
                                  >
                                    {lang === 'hi'
                                      ? `हर 20 लड़ी पर 1 फ्री (+${Math.max(
                                          1,
                                          Math.floor(totalCartBilledLadi / 20)
                                        )} लड़ी)`
                                      : `1 Free per 20 Ladi (+${Math.max(
                                          1,
                                          Math.floor(totalCartBilledLadi / 20)
                                        )} Free)`}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCartSchemeFreeQty(1)}
                                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700 text-[10px] font-extrabold text-orange-800 dark:text-orange-300 hover:bg-orange-100 transition"
                                  >
                                    +1 Ladi Free
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCartSchemeFreeQty(2)}
                                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700 text-[10px] font-extrabold text-orange-800 dark:text-orange-300 hover:bg-orange-100 transition"
                                  >
                                    +2 Ladi Free
                                  </button>
                                  {cartSchemeFreeQty > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setCartSchemeFreeQty(0)}
                                      className="px-1.5 py-0.5 text-[10px] font-bold text-rose-600 hover:underline ml-auto"
                                    >
                                      {lang === 'hi' ? 'हटाएं' : 'Remove'}
                                    </button>
                                  )}
                                </div>

                                {/* Optional: Which item's stock to deduct for the free ladi */}
                                {cartSchemeFreeQty > 0 && !isOldPadBill && (
                                  <div>
                                    <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                                      {lang === 'hi'
                                        ? 'फ्री लड़ी किस आइटम के स्टॉक से काटनी है?'
                                        : 'Deduct free ladi stock from which product?'}
                                    </label>
                                    <select
                                      value={cartSchemeFreeProductId}
                                      onChange={(e) => setCartSchemeFreeProductId(e.target.value)}
                                      className="w-full bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                                    >
                                      {cart.map((c) => (
                                        <option key={c.productId} value={c.productId}>
                                          {c.productName} ({lang === 'hi' ? 'कार्ट आइटम' : 'In Cart'})
                                        </option>
                                      ))}
                                      {products
                                        .filter((p) => !cart.some((c) => c.productId === p.id))
                                        .map((p) => (
                                          <option key={p.id} value={p.id}>
                                            {p.name}
                                          </option>
                                        ))}
                                    </select>
                                  </div>
                                )}
                              </div>
                            )}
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
                              <CustomerNameAutocomplete
                                value={customerName}
                                onChange={(val) => setCustomerName(val)}
                                onSelectCustomer={(cust) => {
                                  setCustomerName(cust.name);
                                  if (cust.phone && !customerPhone.trim()) {
                                    setCustomerPhone(cust.phone);
                                  }
                                }}
                                placeholder={
                                  isOldPadBill
                                    ? lang === 'hi'
                                      ? 'ग्राहक नाम (ज़रूरी) *'
                                      : 'Customer Name *'
                                    : lang === 'hi'
                                    ? 'ग्राहक नाम (Optional)'
                                    : 'Customer Name'
                                }
                                lang={lang}
                                bills={bills}
                                inputClassName="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-6 py-1.5 text-xs font-semibold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                              />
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
                              <div className="space-y-2">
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
                                    onClick={() => {
                                      setPaymentMethod('upi');
                                      setShowCartUpiQr(true);
                                    }}
                                    className={`py-1.5 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition ${
                                      paymentMethod === 'upi'
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    <Smartphone className="w-3.5 h-3.5" />
                                    <span>UPI (QR)</span>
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

                                {/* Direct Scan & Pay UPI QR Card during Billing inside Cart Drawer */}
                                {paymentMethod === 'upi' || showCartUpiQr ? (
                                  <UpiQrScannerCard
                                    settings={settings}
                                    amount={grandTotal}
                                    billNumber={currentBillNumber}
                                    lang={lang}
                                    compact
                                    onClose={
                                      paymentMethod !== 'upi'
                                        ? () => setShowCartUpiQr(false)
                                        : undefined
                                    }
                                  />
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setShowCartUpiQr(true)}
                                    className="w-full py-1.5 px-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-[11px] font-extrabold flex items-center justify-center gap-1.5 hover:bg-blue-100 transition"
                                  >
                                    <QrCode className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                    <span>
                                      {lang === 'hi'
                                        ? 'UPI QR कोड दिखाएं (ग्राहक से स्कैन कराएं)'
                                        : 'Show UPI QR Code (Customer Scan & Pay)'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {/* FLOATING 'BULK PRICE EDIT' BAR (Appears automatically when items are selected via checkboxes!) */}
                    <AnimatePresence>
                      {selectedBulkProductIds.length > 0 && cart.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: 16 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 16 }}
                          className="px-3.5 py-2 bg-indigo-600 text-white flex items-center justify-between gap-2 shadow-lg shrink-0"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-white/20 font-black text-xs flex items-center justify-center shrink-0">
                              {selectedBulkProductIds.length}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-black truncate">
                                {lang === 'hi'
                                  ? `${selectedBulkProductIds.length} आइटम चुने गए`
                                  : `${selectedBulkProductIds.length} Items Selected`}
                              </div>
                              <div className="text-[10px] text-indigo-100 font-semibold truncate">
                                {lang === 'hi'
                                  ? 'एक साथ नया लड़ी / बॉक्स भाव सेट करें'
                                  : 'Set uniform Ladi or Carton price at once'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setIsBulkPriceModalOpen(true)}
                              className="px-3 py-1.5 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 font-black text-xs shadow-xs active:scale-95 transition flex items-center gap-1.5"
                            >
                              <Tag className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'hi'
                                  ? 'Bulk Price Edit (भाव बदलें)'
                                  : 'Bulk Price Edit'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={handleClearBulkSelection}
                              className="p-1.5 rounded-lg bg-indigo-700/80 hover:bg-indigo-800 text-indigo-100"
                              title={lang === 'hi' ? 'चयन हटाएं' : 'Clear selection'}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Sticky Drawer Footer: Smart Settle Toggle, Discount, Grand Total & Save Bill Button */}
                    {cart.length > 0 && (
                      <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5 shrink-0">
                        {/* SMART SETTLE TOGGLE CARD (e.g. 293 -> 290, ₹3 waiver, marks bill 100% Fully Paid in Ledger with ₹0 balance due!) */}
                        <div
                          className={`rounded-xl border p-2.5 transition space-y-2 ${
                            isSmartSettleEnabled
                              ? 'bg-teal-50/90 dark:bg-teal-950/40 border-teal-400 dark:border-teal-600'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const nextState = !isSmartSettleEnabled;
                                setIsSmartSettleEnabled(nextState);
                                if (nextState && smartSettleWaiver === 0) {
                                  const autoRem =
                                    baseTotalBeforeSmartWaiver > 10
                                      ? baseTotalBeforeSmartWaiver % 10
                                      : 0;
                                  setSmartSettleWaiver(autoRem);
                                }
                              }}
                              className="flex items-center gap-2 text-left flex-1 min-w-0"
                            >
                              <div
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                  isSmartSettleEnabled
                                    ? 'bg-teal-600 text-white'
                                    : 'bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300'
                                }`}
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                                  <span>
                                    {lang === 'hi'
                                      ? 'Smart Settle (छुट्टा / राउंड-ऑफ सेटल)'
                                      : 'Smart Settle (Chutta Waiver Settle)'}
                                  </span>
                                  {isSmartSettleEnabled && effectiveSmartWaiver > 0 && (
                                    <span className="px-1.5 py-0.2 rounded bg-teal-600 text-white text-[9.5px] font-black">
                                      -₹{effectiveSmartWaiver} Waiver
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                                  {isSmartSettleEnabled
                                    ? lang === 'hi'
                                      ? `बिल ₹${baseTotalBeforeSmartWaiver} ➔ ₹${grandTotal} में पूर्ण चुकता (लेजर बकाया ₹0)`
                                      : `Bill ₹${baseTotalBeforeSmartWaiver} ➔ Settled at ₹${grandTotal} (Ledger Due ₹0)`
                                    : lang === 'hi'
                                    ? `जैसे ₹293 को ₹290 में सेटल करें (₹3 छूट नोट के साथ बकाया ₹0)`
                                    : `e.g. Settle ₹293 at ₹290 (₹3 waiver note & ₹0 due in ledger)`}
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                const nextState = !isSmartSettleEnabled;
                                setIsSmartSettleEnabled(nextState);
                                if (nextState && smartSettleWaiver === 0) {
                                  const autoRem =
                                    baseTotalBeforeSmartWaiver > 10
                                      ? baseTotalBeforeSmartWaiver % 10
                                      : 0;
                                  setSmartSettleWaiver(autoRem);
                                }
                              }}
                              className={`w-10 h-5.5 rounded-full p-0.5 transition-colors shrink-0 ${
                                isSmartSettleEnabled
                                  ? 'bg-teal-600'
                                  : 'bg-slate-300 dark:bg-slate-700'
                              }`}
                            >
                              <div
                                className={`w-4.5 h-4.5 rounded-full bg-white transition-transform ${
                                  isSmartSettleEnabled ? 'translate-x-4.5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>

                          {isSmartSettleEnabled && (
                            <div className="pt-2 border-t border-teal-200/80 dark:border-teal-800/60 space-y-2">
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="text-[10px] font-extrabold text-teal-900 dark:text-teal-200 block mb-0.5">
                                    {lang === 'hi'
                                      ? 'छुट्टा छूट / Waiver (₹)'
                                      : 'Adjustment / Waiver (₹)'}
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    max={baseTotalBeforeSmartWaiver}
                                    value={smartSettleWaiver === 0 ? '' : smartSettleWaiver}
                                    placeholder="0"
                                    onChange={(e) =>
                                      setSmartSettleWaiver(
                                        Math.min(
                                          baseTotalBeforeSmartWaiver,
                                          Math.max(0, parseInt(e.target.value) || 0)
                                        )
                                      )
                                    }
                                    className="w-full bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700 rounded-lg px-2.5 py-1 text-xs font-black text-teal-800 dark:text-teal-300 focus:outline-none focus:border-teal-600"
                                  />
                                </div>

                                <div>
                                  <label className="text-[10px] font-extrabold text-slate-700 dark:text-slate-300 block mb-0.5">
                                    {lang === 'hi'
                                      ? 'ग्राहक से प्राप्त सेटल ₹'
                                      : 'Customer Pays Settled ₹'}
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    max={baseTotalBeforeSmartWaiver}
                                    value={grandTotal === 0 ? '' : grandTotal}
                                    placeholder={String(baseTotalBeforeSmartWaiver)}
                                    onChange={(e) => {
                                      const targetPay = Math.min(
                                        baseTotalBeforeSmartWaiver,
                                        Math.max(0, parseInt(e.target.value) || 0)
                                      );
                                      setSmartSettleWaiver(
                                        Math.max(0, baseTotalBeforeSmartWaiver - targetPay)
                                      );
                                    }}
                                    className="w-full bg-white dark:bg-slate-900 border border-emerald-400 dark:border-emerald-700 rounded-lg px-2.5 py-1 text-xs font-black text-emerald-700 dark:text-emerald-300 focus:outline-none focus:border-emerald-600"
                                  />
                                </div>
                              </div>

                              {/* Quick 1-Tap Waiver Adjustment Pills */}
                              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                                {baseTotalBeforeSmartWaiver > 10 &&
                                  baseTotalBeforeSmartWaiver % 10 !== 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSmartSettleWaiver(baseTotalBeforeSmartWaiver % 10)
                                      }
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-black border shrink-0 transition ${
                                        smartSettleWaiver === baseTotalBeforeSmartWaiver % 10
                                          ? 'bg-teal-600 text-white border-teal-600'
                                          : 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-200 border-teal-300 dark:border-teal-700'
                                      }`}
                                    >
                                      {lang === 'hi'
                                        ? `✨ ₹${Math.floor(baseTotalBeforeSmartWaiver / 10) * 10} सेटल (-₹${baseTotalBeforeSmartWaiver % 10})`
                                        : `✨ Settle ₹${Math.floor(baseTotalBeforeSmartWaiver / 10) * 10} (-₹${baseTotalBeforeSmartWaiver % 10})`}
                                    </button>
                                  )}
                                {[1, 2, 3, 5, 10].map((wVal) => (
                                  <button
                                    key={wVal}
                                    type="button"
                                    onClick={() => setSmartSettleWaiver(wVal)}
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border shrink-0 transition ${
                                      smartSettleWaiver === wVal
                                        ? 'bg-teal-600 text-white border-teal-600'
                                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    -₹{wVal}
                                  </button>
                                ))}
                              </div>

                              <div className="text-[10px] font-bold text-teal-900 dark:text-teal-200 bg-teal-100/70 dark:bg-teal-900/40 px-2.5 py-1 rounded-lg flex items-center justify-between">
                                <span>
                                  {lang === 'hi'
                                    ? `✅ लेजर में पूर्ण चुकता (Paid) • बकाया: ₹0`
                                    : `✅ Marked Fully Paid in Ledger • Due: ₹0`}
                                </span>
                                <span className="font-black">
                                  {lang === 'hi'
                                    ? `नोट: ₹${effectiveSmartWaiver} छूट`
                                    : `Note: ₹${effectiveSmartWaiver} Waiver`}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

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
                            {discount > 0 && (
                              <button
                                type="button"
                                onClick={() => setDiscount(0)}
                                className="text-[10px] font-extrabold text-rose-600 hover:underline"
                              >
                                {lang === 'hi' ? 'हटाएं' : 'Reset'}
                              </button>
                            )}
                          </div>

                          <div className="text-right">
                            <span className="text-[10px] text-slate-400 font-bold uppercase block">
                              {isSmartSettleEnabled && effectiveSmartWaiver > 0
                                ? lang === 'hi'
                                  ? `Smart Settle (₹${baseTotalBeforeSmartWaiver} - ₹${effectiveSmartWaiver})`
                                  : `Smart Settle (₹${baseTotalBeforeSmartWaiver} - ₹${effectiveSmartWaiver})`
                                : isOldPadBill && parsedAlreadyPaid > 0
                                ? lang === 'hi'
                                  ? `कुल ₹${grandTotal} • बाकी उधार`
                                  : `Total ₹${grandTotal} • Net Due`
                                : lang === 'hi'
                                ? `कुल बिल (${totalCartBilledLadi} लड़ी${
                                    cartSchemeFreeQty > 0 ? ` + ${cartSchemeFreeQty} फ्री` : ''
                                  })`
                                : `Grand Total (${totalCartBilledLadi}L${
                                    cartSchemeFreeQty > 0 ? `+${cartSchemeFreeQty} Free` : ''
                                  })`}
                            </span>
                            <span className="text-lg font-black text-slate-900 dark:text-white">
                              ₹
                              {(isOldPadBill && !isSmartSettleEnabled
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
                              ? isSmartSettleEnabled
                                ? 'bg-teal-600 hover:bg-teal-500 text-white'
                                : isOldPadBill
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
                            {isSmartSettleEnabled
                              ? lang === 'hi'
                                ? `Smart Settle बिल सेव करें (Paid • बकाया ₹0) • ₹${grandTotal.toLocaleString(
                                    'en-IN'
                                  )}`
                                : `Save Smart Settled Bill (Paid • Due ₹0) • ₹${grandTotal.toLocaleString(
                                    'en-IN'
                                  )}`
                              : isOldPadBill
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
                              ? `बिल सेव करें (${totalCartOutLadi} लड़ी) • ₹${grandTotal.toLocaleString(
                                  'en-IN'
                                )}`
                              : `Save Bill (${totalCartOutLadi} Ladi) • ₹${grandTotal.toLocaleString(
                                  'en-IN'
                                )}`}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* BULK PRICE EDIT MODAL (Opened when clicking Floating 'Bulk Price Edit' Button) */}
            <AnimatePresence>
              {isBulkPriceModalOpen && (
                <div
                  onClick={() => setIsBulkPriceModalOpen(false)}
                  className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
                >
                  <motion.div
                    onClick={(e) => e.stopPropagation()}
                    initial={{ opacity: 0, scale: 0.94, y: 20 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, y: 20 }}
                    className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-indigo-200 dark:border-indigo-800 overflow-hidden"
                  >
                    <div className="p-4 bg-gradient-to-r from-indigo-600 to-violet-700 text-white flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
                          <Tag className="w-4.5 h-4.5" />
                        </div>
                        <div>
                          <h3 className="font-black text-sm">
                            {lang === 'hi'
                              ? 'Bulk Price Edit (एक साथ भाव बदलें)'
                              : 'Bulk Price Edit'}
                          </h3>
                          <p className="text-[11px] text-indigo-100 font-semibold">
                            {lang === 'hi'
                              ? `${selectedBulkProductIds.length} चुने गए आइटम का एक समान रेट सेट करें`
                              : `Set uniform price for ${selectedBulkProductIds.length} selected items`}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsBulkPriceModalOpen(false)}
                        className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-4 space-y-3.5">
                      {/* 1-Click Category Tags Selection inside Bulk Price Edit Modal */}
                      {cartCategoryBreakdown.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-extrabold text-indigo-900 dark:text-indigo-200 flex items-center gap-1">
                              <Tag className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                              <span>
                                {lang === 'hi'
                                  ? 'कैटेगरी टैग से एक साथ चुनें (जैसे: नमकीन):'
                                  : 'Select by Category Tag (1-Tap):'}
                              </span>
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {cartCategoryBreakdown.map((catInfo) => {
                              const catIds = cart
                                .filter((it) => getCartItemCategory(it.productId) === catInfo.category)
                                .map((it) => it.productId);
                              const selectedInCatCount = catIds.filter((id) =>
                                selectedBulkProductIds.includes(id)
                              ).length;
                              const isAllCatSelected =
                                catIds.length > 0 && selectedInCatCount === catIds.length;
                              const isPartialCatSelected =
                                selectedInCatCount > 0 && !isAllCatSelected;

                              return (
                                <button
                                  key={catInfo.category}
                                  type="button"
                                  onClick={() => handleSelectBulkByCategory(catInfo.category)}
                                  className={`px-2.5 py-1 rounded-xl text-[11px] font-black border transition flex items-center gap-1.5 ${
                                    isAllCatSelected
                                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                      : isPartialCatSelected
                                      ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border-indigo-400 dark:border-indigo-600'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                  }`}
                                >
                                  <span>{isAllCatSelected ? '✓' : '🏷️'}</span>
                                  <span>{catInfo.category}</span>
                                  <span
                                    className={`text-[10px] px-1.5 py-0.2 rounded-md ${
                                      isAllCatSelected
                                        ? 'bg-white/20 text-white'
                                        : 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400'
                                    }`}
                                  >
                                    {selectedInCatCount > 0
                                      ? `${selectedInCatCount}/${catInfo.itemCount}`
                                      : `${catInfo.itemCount}`}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Selected items preview chips */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-extrabold text-slate-600 dark:text-slate-300">
                            {lang === 'hi'
                              ? `चुने गए आइटम (${selectedBulkProductIds.length} / ${cart.length}):`
                              : `Selected Items (${selectedBulkProductIds.length} / ${cart.length}):`}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleSelectAllBulkProducts}
                              className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                              {lang === 'hi' ? 'सब चुनें' : 'Select All'}
                            </button>
                            <span className="text-slate-300">•</span>
                            <button
                              type="button"
                              onClick={handleClearBulkSelection}
                              className="text-[10px] font-bold text-rose-600 hover:underline"
                            >
                              {lang === 'hi' ? 'हटाएं' : 'Clear'}
                            </button>
                          </div>
                        </div>

                        <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                          {cart.map((cItem) => {
                            const isSel = selectedBulkProductIds.includes(cItem.productId);
                            return (
                              <button
                                key={cItem.productId}
                                type="button"
                                onClick={() => handleToggleBulkSelectProduct(cItem.productId)}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border transition flex items-center gap-1 ${
                                  isSel
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <span>{isSel ? '✓' : '+'}</span>
                                <span className="truncate max-w-[130px]">{cItem.productName}</span>
                                <span className="opacity-80">(₹{cItem.piecePrice})</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Uniform Ladi Price Input + Quick Rate Pills */}
                      <div>
                        <label className="text-xs font-black text-slate-800 dark:text-slate-200 block mb-1">
                          {lang === 'hi'
                            ? 'नया लड़ी भाव (Uniform Ladi Price ₹ / Ladi)'
                            : 'Uniform Ladi Price (₹ / Ladi)'}
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-2 text-sm font-black text-indigo-600">
                            ₹
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            autoFocus
                            placeholder={lang === 'hi' ? 'जैसे: 45' : 'e.g. 45'}
                            value={bulkPiecePriceInput}
                            onChange={(e) => setBulkPiecePriceInput(e.target.value)}
                            className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border-2 border-indigo-300 dark:border-indigo-700 rounded-xl text-sm font-black text-slate-900 dark:text-white focus:outline-none focus:border-indigo-600"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar mt-1.5 pb-0.5">
                          {[40, 42, 43, 44, 45, 46, 48, 50, 55, 90].map((presetRate) => (
                            <button
                              key={presetRate}
                              type="button"
                              onClick={() => setBulkPiecePriceInput(String(presetRate))}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-black border shrink-0 transition ${
                                bulkPiecePriceInput === String(presetRate)
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                              }`}
                            >
                              ₹{presetRate}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Uniform Carton / Box Price Input */}
                      <div>
                        <label className="text-xs font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                          {lang === 'hi'
                            ? 'नया बॉक्स भाव (Uniform Carton/Box Price ₹) — वैकल्पिक'
                            : 'Uniform Carton / Box Price (₹ / Box) — Optional'}
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-2 text-sm font-black text-slate-400">
                            ₹
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder={
                              lang === 'hi'
                                ? 'केवल लड़ी रेट बदलने के लिए खाली छोड़ें'
                                : 'Leave blank to only update Ladi price'
                            }
                            value={bulkCartonPriceInput}
                            onChange={(e) => setBulkCartonPriceInput(e.target.value)}
                            className="w-full pl-7 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-indigo-600"
                          />
                        </div>
                      </div>

                      {/* Modal Action Buttons */}
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleApplyBulkPriceToSelected}
                          className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs shadow-md active:scale-95 transition flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-4 h-4" />
                          <span>
                            {lang === 'hi'
                              ? `${selectedBulkProductIds.length} आइटम पर रेट लागू करें`
                              : `Apply to ${selectedBulkProductIds.length} Selected Items`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            handleResetBulkPriceToDefault();
                            setIsBulkPriceModalOpen(false);
                          }}
                          className="py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-indigo-600 font-extrabold text-xs flex items-center gap-1"
                          title={
                            lang === 'hi'
                              ? 'डिफ़ॉल्ट रेट रीसेट करें'
                              : 'Reset selected to default price'
                          }
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{lang === 'hi' ? 'डिफ़ॉल्ट' : 'Reset'}</span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </>,
          document.body
        )}

      {/* Full-Page Product Catalogue (Grid / List View + Swipeable Full Product View with ONLY Ladi Price & Cart Summary) */}
      <ProductCataloguePage
        isOpen={isCataloguePageOpen}
        onClose={() => {
          setIsCataloguePageOpen(false);
          setCatalogueInitialProduct(null);
        }}
        products={products}
        cart={cart}
        totalCartLadi={totalCartBilledLadi}
        totalCartValue={subtotal}
        isOldPadBill={isOldPadBill}
        onAddLadiToCart={(prod) => handleAddToCart(prod)}
        onUpdateLadiQty={(prodId, boxQty, ladiQty) =>
          handleUpdateItemQty(prodId, boxQty, ladiQty)
        }
        onRemoveFromCart={(prodId) => handleRemoveFromCart(prodId)}
        onOpenCartDrawer={() => setIsCartOpen(true)}
        initialSelectedProduct={catalogueInitialProduct}
        lang={lang}
      />

      {/* Full-Screen Customer Showcase Carousel with Direct Add-to-Cart Controls in Billing */}
      <ProductImageViewerModal
        product={viewerProduct}
        isOpen={Boolean(viewerProduct)}
        onClose={() => setViewerProduct(null)}
        lang={lang}
        initialIndex={viewerInitialIndex}
        cartItem={
          viewerProduct
            ? cart.find((item) => item.productId === viewerProduct.id)
            : undefined
        }
        onAddLadiToCart={(prod) => handleAddToCart(prod)}
        onAddBoxToCart={(prod) => handleAddBoxToCart(prod)}
        onUpdateCartQty={(prodId, boxQty, ladiQty) => {
          if (boxQty <= 0 && ladiQty <= 0) {
            handleRemoveFromCart(prodId);
          } else {
            handleUpdateItemQty(prodId, boxQty, ladiQty);
          }
        }}
        onViewCart={() => setIsCartOpen(true)}
      />
    </div>
  );
};
