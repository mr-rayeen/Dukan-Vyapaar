import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bill,
  BillingPreset,
  BillingPresetItem,
  BillItem,
  MixBoxComponentItem,
  MixBoxGroup,
  PaymentMethod,
  Product,
  ShopSettings,
} from '../../types';
import { calculateItemTotal, decomposePieces, formatStock } from '../../utils/stockLogic';
import {
  formatPerLadiAmount,
  POUCHES_PER_LADI,
  resolveProductBuyPricePerLadi,
} from '../../utils/analyticsLogic';
import {
  calculateSubtotalWithMixBoxes,
  getPackedLadiByProductMap,
  sanitizeMixBoxesForCart,
} from '../../utils/mixBoxUtils';
import {
  getTodayDateInput,
  isNotTodayDateInput,
  formatShortDisplayDate,
  dateInputToIso,
} from '../../utils/dateUtils';
import { getStoredBillingPresets, saveStoredBillingPresets } from '../../utils/storage';
import {
  buildCustomerDirectory,
  matchesSpaceInsensitive,
  normalizeForSpaceInsensitiveSearch,
} from '../../utils/searchUtils';
import { getProductImages } from '../../utils/imageUtils';
import { CustomerNameAutocomplete } from '../common/CustomerNameAutocomplete';
import { ProductImageViewerModal } from '../common/ProductImageViewerModal';
import { ProductCataloguePage } from './ProductCataloguePage';
import { UpiQrScannerCard } from './UpiQrScannerCard';
import { generateUniqueId } from '../../utils/idGenerator';
import { useBackHandler } from '../../utils/hapticAndBack';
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
  Camera,
  Upload,
  Loader2,
  MapPin,
  Eye,
  EyeOff,
  StickyNote,
  Edit3,
} from 'lucide-react';
import {
  getNextInvoiceNumber,
  getStoredNextInvoiceNumber,
  saveNextInvoiceNumber,
} from '../../utils/invoiceNumberUtils';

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
  mixBoxes?: MixBoxGroup[];
  isOldPadBill?: boolean;
  recentlyAddedIds?: string[];
  selectedBulkProductIds?: string[];
  isSmartSettleEnabled?: boolean;
  smartSettleWaiver?: number;
  cartSchemeFreeQty?: number;
  cartSchemeFreeProductId?: string;
  cartSchemeFreePouchQty?: number;
  cartSchemeFreePouchProductId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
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
    Array.isArray(initialCartDraft.cart)
      ? initialCartDraft.cart.filter(
          (it) => (it.cartonQty || 0) * (it.packSize || 1) + (it.pieceQty || 0) > 0
        )
      : []
  );
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [isCartSearchOpen, setIsCartSearchOpen] = useState<boolean>(false);
  const [cartSearchQuery, setCartSearchQuery] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const cartSearchInputRef = useRef<HTMLInputElement>(null);

  // Track recently added product IDs so recently added items automatically float to the very top of the billing list
  const [recentlyAddedIds, setRecentlyAddedIds] = useState<string[]>(() =>
    Array.isArray(initialCartDraft.recentlyAddedIds) ? initialCartDraft.recentlyAddedIds : []
  );

  // Track which cart items have custom rate editor expanded (hidden by default!)
  const [customRateOpenMap, setCustomRateOpenMap] = useState<Record<string, boolean>>({});

  // Track which cart items have the Box stepper expanded (Ladi-first by default!)
  const [boxStepperOpenMap, setBoxStepperOpenMap] = useState<Record<string, boolean>>({});

  // Tap-and-Hold (Long Press) timer & touch position refs for smooth full-card selection in Cart
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);
  const longPressStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const [pressingProductId, setPressingProductId] = useState<string | null>(null);

  // Multi-Select Bulk Price Change inside Cart Drawer (Tap & Hold to select + Floating 'Bulk Price Edit' button + Modal)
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

  // Camera Item-List Scanner state & refs (Click Camera icon -> 2-icon popup: Camera & Upload -> Scans list into Cart & opens Cart)
  const [isScanPopupOpen, setIsScanPopupOpen] = useState<boolean>(false);
  const [isScanningList, setIsScanningList] = useState<boolean>(false);
  const listCameraInputRef = useRef<HTMLInputElement>(null);
  const listUploadInputRef = useRef<HTMLInputElement>(null);

  // Whole-Cart Scheme state (Free Ladi AND Free ₹10 Namkeen Pouches where 1 Ladi = 10 Pouches!)
  const [isCartSchemeOpen, setIsCartSchemeOpen] = useState<boolean>(false);
  const [cartSchemeFreeQty, setCartSchemeFreeQty] = useState<number>(() =>
    typeof initialCartDraft.cartSchemeFreeQty === 'number' ? initialCartDraft.cartSchemeFreeQty : 0
  );
  const [cartSchemeFreeProductId, setCartSchemeFreeProductId] = useState<string>(() =>
    typeof initialCartDraft.cartSchemeFreeProductId === 'string'
      ? initialCartDraft.cartSchemeFreeProductId
      : ''
  );
  const [cartSchemeFreePouchQty, setCartSchemeFreePouchQty] = useState<number>(() =>
    typeof initialCartDraft.cartSchemeFreePouchQty === 'number'
      ? initialCartDraft.cartSchemeFreePouchQty
      : 0
  );
  const [cartSchemeFreePouchProductId, setCartSchemeFreePouchProductId] = useState<string>(() =>
    typeof initialCartDraft.cartSchemeFreePouchProductId === 'string'
      ? initialCartDraft.cartSchemeFreePouchProductId
      : ''
  );

  // Mix Box Packing & Custom Box Rate state (Packs subset of cart ladi into e.g. '1 Box Namkeen Mix' or '1 Box Snacks Mix' on invoice)
  const [mixBoxes, setMixBoxes] = useState<MixBoxGroup[]>(() =>
    Array.isArray(initialCartDraft.mixBoxes) ? initialCartDraft.mixBoxes : []
  );
  const [isMixBoxModalOpen, setIsMixBoxModalOpen] = useState<boolean>(false);
  const [editingMixBoxId, setEditingMixBoxId] = useState<string | null>(null);
  const [mixBoxCategoryFilter, setMixBoxCategoryFilter] = useState<string>('all');
  const [mixBoxNameInput, setMixBoxNameInput] = useState<string>('');
  const [mixBoxTargetSizeInput, setMixBoxTargetSizeInput] = useState<string>('20');
  const [mixBoxAllocations, setMixBoxAllocations] = useState<Record<string, number>>({});
  const [mixBoxCustomRateInput, setMixBoxCustomRateInput] = useState<string>('');
  const [isMixBoxRateManuallyEdited, setIsMixBoxRateManuallyEdited] = useState<boolean>(false);
  const [mixBoxFreeQtyInput, setMixBoxFreeQtyInput] = useState<number>(0);
  const [mixBoxFreePouchQtyInput, setMixBoxFreePouchQtyInput] = useState<number>(0);
  const [mixBoxFreeProductIdInput, setMixBoxFreeProductIdInput] = useState<string>('');

  // Keep mixBoxes automatically sanitized whenever cart quantities change
  useEffect(() => {
    setMixBoxes((prev) => {
      if (prev.length === 0) return prev;
      return sanitizeMixBoxesForCart(cart, prev);
    });
  }, [cart]);

  // Custom Mix / Presets state
  const [presets, setPresets] = useState<BillingPreset[]>(() => getStoredBillingPresets());
  const [isPresetModalOpen, setIsPresetModalOpen] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>('');
  const [newPresetMode, setNewPresetMode] = useState<'random_mix' | 'fixed_bundle'>('random_mix');
  const [newPresetCategory, setNewPresetCategory] = useState<string>('all');
  const [newPresetCount, setNewPresetCount] = useState<string>('12');
  const [newPresetLadiEach, setNewPresetLadiEach] = useState<string>('1');
  const [selectedBundleProductIds, setSelectedBundleProductIds] = useState<Record<string, number>>({});

  // Step-by-step mobile Back button / edge-swipe navigation for BillingScreen layers
  useBackHandler(
    Boolean(viewerProduct),
    () => setViewerProduct(null),
    110
  );
  useBackHandler(
    isScanPopupOpen,
    () => setIsScanPopupOpen(false),
    95
  );
  useBackHandler(
    isMixBoxModalOpen,
    () => {
      setIsMixBoxModalOpen(false);
      setEditingMixBoxId(null);
    },
    90
  );
  useBackHandler(
    isPresetModalOpen,
    () => setIsPresetModalOpen(false),
    90
  );
  useBackHandler(
    isBulkPriceModalOpen,
    () => setIsBulkPriceModalOpen(false),
    90
  );
  useBackHandler(
    showTopUpiQr,
    () => setShowTopUpiQr(false),
    85
  );
  useBackHandler(
    isCartOpen && showCartUpiQr,
    () => setShowCartUpiQr(false),
    78
  );
  useBackHandler(
    isCartOpen && isCartSchemeOpen,
    () => setIsCartSchemeOpen(false),
    75
  );
  useBackHandler(
    isCartOpen && isCartSearchOpen,
    () => {
      setIsCartSearchOpen(false);
      setCartSearchQuery('');
    },
    74
  );
  useBackHandler(
    isCartOpen && selectedBulkProductIds.length > 0,
    () => setSelectedBulkProductIds([]),
    72
  );
  const handleCloseCart = () => {
    setCart((prev) =>
      prev.filter((it) => (it.cartonQty || 0) * (it.packSize || 1) + (it.pieceQty || 0) > 0)
    );
    setIsCartOpen(false);
  };

  useBackHandler(
    isCartOpen,
    handleCloseCart,
    65
  );
  useBackHandler(
    isCataloguePageOpen,
    () => setIsCataloguePageOpen(false),
    60
  );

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
  const [customerAddress, setCustomerAddress] = useState(
    () => initialCartDraft.customerAddress || ''
  );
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
  const [isCartNoteOpen, setIsCartNoteOpen] = useState<boolean>(() =>
    Boolean(initialCartDraft.padNotes?.trim())
  );
  const [expandedMixBoxIds, setExpandedMixBoxIds] = useState<Record<string, boolean>>({});

  // Persist active cart and billing draft to localStorage so items stay in cart even if app is closed or reopened
  useEffect(() => {
    try {
      const draft: ActiveCartDraft = {
        cart,
        mixBoxes,
        isOldPadBill,
        recentlyAddedIds,
        selectedBulkProductIds: selectedBulkProductIds.filter((id) =>
          cart.some((item) => item.productId === id)
        ),
        isSmartSettleEnabled,
        smartSettleWaiver,
        cartSchemeFreeQty,
        cartSchemeFreeProductId,
        cartSchemeFreePouchQty,
        cartSchemeFreePouchProductId,
        customerName,
        customerPhone,
        customerAddress,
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
    mixBoxes,
    isOldPadBill,
    recentlyAddedIds,
    selectedBulkProductIds,
    isSmartSettleEnabled,
    smartSettleWaiver,
    cartSchemeFreeQty,
    cartSchemeFreeProductId,
    cartSchemeFreePouchQty,
    cartSchemeFreePouchProductId,
    customerName,
    customerPhone,
    customerAddress,
    paymentMethod,
    discount,
    customPadBillNo,
    directPadTotal,
    alreadyPaidOnPad,
    alreadyPaidMethod,
    padNotes,
  ]);

  // Persistent editable Invoice Number with smart series auto-increment (e.g. INV-2026-D56 -> D57 ... D100 -> F01)
  const [invoiceNumber, setInvoiceNumber] = useState<string>(
    () =>
      getStoredNextInvoiceNumber() ||
      `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [isEditingInvoiceNo, setIsEditingInvoiceNo] = useState<boolean>(false);
  const [invoiceNoDraft, setInvoiceNoDraft] = useState<string>('');

  const currentBillNumber = useMemo(() => {
    if (isOldPadBill) {
      if (customPadBillNo.trim()) return customPadBillNo.trim();
      return /^INV-/i.test(invoiceNumber)
        ? invoiceNumber.replace(/^INV-/i, 'PAD-')
        : `PAD-${invoiceNumber}`;
    }
    return invoiceNumber;
  }, [isOldPadBill, customPadBillNo, invoiceNumber]);

  const handleOpenEditInvoiceNo = () => {
    setInvoiceNoDraft(invoiceNumber);
    setIsEditingInvoiceNo(true);
  };

  const handleSaveInvoiceNo = () => {
    const trimmed = invoiceNoDraft.trim();
    if (!trimmed) {
      setIsEditingInvoiceNo(false);
      return;
    }
    setInvoiceNumber(trimmed);
    saveNextInvoiceNumber(trimmed);
    setIsEditingInvoiceNo(false);
    showToast({
      type: 'success',
      title: lang === 'hi' ? 'इनवॉइस नंबर सेव हो गया' : 'Invoice Number Updated',
      message: `${trimmed} • ${lang === 'hi' ? 'अगला बिल' : 'Next'}: ${getNextInvoiceNumber(trimmed)}`,
      duration: 2000,
      groupKey: 'invoice-no-edit',
    });
  };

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
        groupKey: 'cart-qty',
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
        groupKey: 'cart-qty',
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
        groupKey: 'cart-qty',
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
        groupKey: 'cart-qty',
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
    setBoxStepperOpenMap((prev) => {
      if (!prev[productId]) return prev;
      const copy = { ...prev };
      delete copy[productId];
      return copy;
    });
    if (nextCart.length === 0) {
      setCartSchemeFreeQty(0);
      setCartSchemeFreePouchQty(0);
      setIsCartSchemeOpen(false);
      setIsBulkPriceModalOpen(false);
      setSelectedBulkProductIds([]);
      setIsSmartSettleEnabled(false);
      setSmartSettleWaiver(0);
      setBoxStepperOpenMap({});
    } else {
      if (cartSchemeFreeProductId === productId) {
        setCartSchemeFreeProductId(nextCart[0].productId);
      }
      if (cartSchemeFreePouchProductId === productId) {
        setCartSchemeFreePouchProductId(nextCart[0].productId);
      }
    }
    if (removed) {
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'कार्ट से आइटम हटाया गया' : 'Removed from Cart',
        message: removed.productName,
        duration: 1500,
        groupKey: 'cart-qty',
      });
    }
  };

  // Unified category resolver for any cart product
  const getCartItemCategory = (productId: string): string => {
    const prod = products.find((p) => p.id === productId);
    return prod?.category?.trim() || (lang === 'hi' ? 'अन्य (General)' : 'General');
  };

  // Multi-Select Bulk Price Helpers inside Cart (Triggered by Tap & Hold)
  const handleToggleBulkSelectProduct = (productId: string) => {
    setSelectedBulkProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const startItemLongPress = (productId: string, e: React.PointerEvent<HTMLElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl && (targetEl.tagName === 'INPUT' || targetEl.tagName === 'SELECT')) {
      return;
    }
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTriggeredRef.current = false;
    longPressStartPosRef.current = { x: e.clientX, y: e.clientY };
    setPressingProductId(productId);

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      longPressTimerRef.current = null;
      setPressingProductId(null);
      try {
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(35);
        }
      } catch {
        // ignore
      }
      handleToggleBulkSelectProduct(productId);
    }, 280);
  };

  const handleItemPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!longPressStartPosRef.current || !longPressTimerRef.current) return;
    const dist = Math.hypot(
      e.clientX - longPressStartPosRef.current.x,
      e.clientY - longPressStartPosRef.current.y
    );
    if (dist > 14) {
      cancelItemLongPress();
    }
  };

  const cancelItemLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartPosRef.current = null;
    setPressingProductId(null);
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

  // Total Free Ladi from Mix Boxes
  const totalMixBoxFreeLadi = useMemo(
    () => mixBoxes.reduce((acc, b) => acc + (b.freeLadiQty || 0), 0),
    [mixBoxes]
  );

  // Total Free Pouches from Mix Boxes
  const totalMixBoxFreePouch = useMemo(
    () => mixBoxes.reduce((acc, b) => acc + (b.freePouchQty || 0), 0),
    [mixBoxes]
  );

  // Total Combined Free Ladi (Whole-Cart Scheme + Mix Box Schemes)
  const totalCombinedFreeLadi = useMemo(
    () => (cartSchemeFreeQty || 0) + totalMixBoxFreeLadi,
    [cartSchemeFreeQty, totalMixBoxFreeLadi]
  );

  // Total Combined Free Pouches (Whole-Cart Scheme + Mix Box Schemes)
  const totalCombinedFreePouch = useMemo(
    () => (cartSchemeFreePouchQty || 0) + totalMixBoxFreePouch,
    [cartSchemeFreePouchQty, totalMixBoxFreePouch]
  );

  // Total Ladi including Whole-Cart Scheme Free Ladi & Mix Box Free Ladi
  const totalCartOutLadi = useMemo(
    () => totalCartBilledLadi + totalCombinedFreeLadi,
    [totalCartBilledLadi, totalCombinedFreeLadi]
  );

  // Map of how many ladi of each product are already packed in Mix Boxes
  const packedLadiByProductMap = useMemo(
    () => getPackedLadiByProductMap(mixBoxes),
    [mixBoxes]
  );

  // Category-wise Ladi & Box Breakdown in Cart!
  const cartCategoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        category: string;
        totalLadi: number;
        unpackedLadi: number;
        boxes: number;
        looseLadi: number;
        itemCount: number;
      }
    >();

    cart.forEach((item) => {
      const prod = products.find((p) => p.id === item.productId);
      const cat = prod?.category?.trim() || (lang === 'hi' ? 'अन्य (General)' : 'General');
      const itemTotalLadi = item.cartonQty * item.packSize + item.pieceQty;
      const packedInBoxes = packedLadiByProductMap.get(item.productId) || 0;
      const unpackedForThisItem = Math.max(0, itemTotalLadi - packedInBoxes);
      const existing = map.get(cat) || {
        category: cat,
        totalLadi: 0,
        unpackedLadi: 0,
        boxes: 0,
        looseLadi: 0,
        itemCount: 0,
      };
      existing.totalLadi += itemTotalLadi;
      existing.unpackedLadi += unpackedForThisItem;
      existing.boxes += item.cartonQty;
      existing.looseLadi += item.pieceQty;
      existing.itemCount += 1;
      map.set(cat, existing);
    });

    return Array.from(map.values());
  }, [cart, products, lang, packedLadiByProductMap]);

  // Helper: Compute effective per-ladi price for a cart item
  const getEffectiveCartItemLadiPrice = (item: BillItem): number => {
    const totalLadi = item.cartonQty * item.packSize + item.pieceQty;
    if (totalLadi <= 0) return item.piecePrice;
    return item.totalAmount / totalLadi;
  };

  // Auto-allocate target ladi count across eligible cart items (for 1-tap 12 Ladi / 20 Ladi box packing)
  const computeAutoAllocationsForCategory = (
    catFilter: string,
    targetLadiCount: number,
    ignoreBoxId: string | null = editingMixBoxId,
    onlySelectedIds?: string[]
  ): Record<string, number> => {
    const otherBoxes = ignoreBoxId
      ? mixBoxes.filter((b) => b.id !== ignoreBoxId)
      : mixBoxes;
    const otherPackedMap = getPackedLadiByProductMap(otherBoxes);

    const eligibleItems = cart
      .map((item) => {
        const totalLadi = item.cartonQty * item.packSize + item.pieceQty;
        const alreadyPacked = otherPackedMap.get(item.productId) || 0;
        const maxAvailable = Math.max(0, totalLadi - alreadyPacked);
        const cat = getCartItemCategory(item.productId);
        return {
          productId: item.productId,
          category: cat,
          maxAvailable,
        };
      })
      .filter((it) => {
        if (it.maxAvailable <= 0) return false;
        if (onlySelectedIds && onlySelectedIds.length > 0) {
          return onlySelectedIds.includes(it.productId);
        }
        if (catFilter !== 'all') {
          return it.category === catFilter;
        }
        return true;
      });

    const nextAlloc: Record<string, number> = {};
    let remainingToPack = Math.max(0, targetLadiCount);

    for (const it of eligibleItems) {
      if (remainingToPack <= 0) {
        nextAlloc[it.productId] = 0;
        continue;
      }
      const take = Math.min(it.maxAvailable, remainingToPack);
      nextAlloc[it.productId] = take;
      remainingToPack -= take;
    }

    return nextAlloc;
  };

  // Calculate default sum of packed ladi for a given allocation map
  const computeAllocationsDefaultSum = (allocMap: Record<string, number>): number => {
    let sum = 0;
    cart.forEach((item) => {
      const qty = allocMap[item.productId] || 0;
      if (qty > 0) {
        sum += qty * getEffectiveCartItemLadiPrice(item);
      }
    });
    return Math.round(sum);
  };

  // Open Mix Box Builder Modal (new or edit existing box)
  const handleOpenMixBoxModal = (options?: {
    category?: string;
    fromSelectedIds?: string[];
    editBox?: MixBoxGroup;
  }) => {
    if (options?.editBox) {
      const box = options.editBox;
      setEditingMixBoxId(box.id);
      const cat = box.category || 'all';
      setMixBoxCategoryFilter(cat);
      setMixBoxNameInput(box.boxName);
      setMixBoxTargetSizeInput(String(box.targetLadiPerBox || box.totalPackedLadi || 20));
      const alloc: Record<string, number> = {};
      box.items.forEach((bi) => {
        alloc[bi.productId] = bi.pieceQty;
      });
      setMixBoxAllocations(alloc);
      setMixBoxCustomRateInput(String(box.customBoxAmount));
      const defaultSum = computeAllocationsDefaultSum(alloc);
      setMixBoxRateManuallyEditedHelper(box.customBoxAmount !== defaultSum);
      setMixBoxFreeQtyInput(box.freeLadiQty || 0);
      setMixBoxFreePouchQtyInput(box.freePouchQty || 0);
      setMixBoxFreeProductIdInput(
        box.freeProductId || box.items[0]?.productId || cart[0]?.productId || ''
      );
      setIsMixBoxModalOpen(true);
      return;
    }

    setEditingMixBoxId(null);
    // Pick best default category (either requested category, or category with most unpacked ladi)
    let chosenCat = options?.category || 'all';
    if (!options?.category && !options?.fromSelectedIds?.length && cartCategoryBreakdown.length > 0) {
      const sortedCats = [...cartCategoryBreakdown].sort(
        (a, b) => b.unpackedLadi - a.unpackedLadi
      );
      if (sortedCats[0] && sortedCats[0].unpackedLadi > 0) {
        chosenCat = sortedCats[0].category;
      }
    }

    const catEntry = cartCategoryBreakdown.find((c) => c.category === chosenCat);
    const availableInChosen =
      chosenCat === 'all'
        ? cartCategoryBreakdown.reduce((acc, c) => acc + c.unpackedLadi, 0)
        : catEntry?.unpackedLadi || 0;

    // Smart default target size: if >= 20 ladi (like 25 Namkeen), default to 20 Ladi box; if >= 12 (like 15 Snacks), default to 12 Ladi box
    const defaultTarget =
      availableInChosen >= 20 ? 20 : availableInChosen >= 12 ? 12 : availableInChosen;

    const defaultBoxName =
      chosenCat !== 'all'
        ? `${chosenCat} Mix`
        : lang === 'hi'
        ? 'Namkeen Mix'
        : 'Mix Box';

    const initialAlloc = computeAutoAllocationsForCategory(
      chosenCat,
      defaultTarget,
      null,
      options?.fromSelectedIds
    );
    const defaultSum = computeAllocationsDefaultSum(initialAlloc);

    setMixBoxCategoryFilter(chosenCat);
    setMixBoxNameInput(defaultBoxName);
    setMixBoxTargetSizeInput(String(defaultTarget));
    setMixBoxAllocations(initialAlloc);
    setMixBoxCustomRateInput(String(defaultSum));
    setIsMixBoxRateManuallyEdited(false);
    setMixBoxFreeQtyInput(0);
    setMixBoxFreePouchQtyInput(0);
    const firstPackedId =
      Object.keys(initialAlloc).find((id) => initialAlloc[id] > 0) ||
      cart[0]?.productId ||
      '';
    setMixBoxFreeProductIdInput(firstPackedId);
    setIsMixBoxModalOpen(true);
  };

  const setMixBoxRateManuallyEditedHelper = (val: boolean) => {
    setIsMixBoxRateManuallyEdited(val);
  };

  // Switch category inside Mix Box Modal
  const handleChangeMixBoxCategory = (nextCat: string) => {
    setMixBoxCategoryFilter(nextCat);
    const catEntry = cartCategoryBreakdown.find((c) => c.category === nextCat);
    const otherBoxes = editingMixBoxId
      ? mixBoxes.filter((b) => b.id !== editingMixBoxId)
      : mixBoxes;
    const otherPackedMap = getPackedLadiByProductMap(otherBoxes);

    const availableInCat = cart.reduce((acc, item) => {
      if (nextCat !== 'all' && getCartItemCategory(item.productId) !== nextCat) return acc;
      const totalLadi = item.cartonQty * item.packSize + item.pieceQty;
      const alreadyPacked = otherPackedMap.get(item.productId) || 0;
      return acc + Math.max(0, totalLadi - alreadyPacked);
    }, 0);

    const nextTarget =
      availableInCat >= 20 ? 20 : availableInCat >= 12 ? 12 : availableInCat;
    setMixBoxTargetSizeInput(String(nextTarget));

    if (!editingMixBoxId) {
      setMixBoxNameInput(
        nextCat !== 'all'
          ? `${catEntry?.category || nextCat} Mix`
          : 'Mix Box'
      );
    }

    const nextAlloc = computeAutoAllocationsForCategory(nextCat, nextTarget, editingMixBoxId);
    setMixBoxAllocations(nextAlloc);
    const defaultSum = computeAllocationsDefaultSum(nextAlloc);
    setMixBoxCustomRateInput(String(defaultSum));
    setIsMixBoxRateManuallyEdited(false);
    const firstPackedId =
      Object.keys(nextAlloc).find((id) => nextAlloc[id] > 0) ||
      cart[0]?.productId ||
      '';
    if (firstPackedId) {
      setMixBoxFreeProductIdInput(firstPackedId);
    }
  };

  // Apply a target ladi count preset (e.g. 12 Ladi, 20 Ladi, 24 Ladi, All) inside Mix Box Modal
  const handleApplyMixBoxTargetCount = (targetCount: number) => {
    setMixBoxTargetSizeInput(String(targetCount));
    const nextAlloc = computeAutoAllocationsForCategory(
      mixBoxCategoryFilter,
      targetCount,
      editingMixBoxId
    );
    setMixBoxAllocations(nextAlloc);
    if (!isMixBoxRateManuallyEdited) {
      setMixBoxCustomRateInput(String(computeAllocationsDefaultSum(nextAlloc)));
    }
  };

  // Update individual product's packed ladi inside Mix Box Modal
  const handleUpdateMixBoxItemLadi = (productId: string, nextQty: number, maxAvail: number) => {
    const safeQty = Math.max(0, Math.min(maxAvail, nextQty));
    setMixBoxAllocations((prev) => {
      const updated = { ...prev, [productId]: safeQty };
      if (!isMixBoxRateManuallyEdited) {
        setMixBoxCustomRateInput(String(computeAllocationsDefaultSum(updated)));
      }
      return updated;
    });
  };

  // Save Mix Box from Modal
  const handleSaveMixBoxFromModal = () => {
    const otherBoxes = editingMixBoxId
      ? mixBoxes.filter((b) => b.id !== editingMixBoxId)
      : mixBoxes;
    const otherPackedMap = getPackedLadiByProductMap(otherBoxes);

    const packedComponents: MixBoxComponentItem[] = [];
    cart.forEach((item) => {
      const totalLadi = item.cartonQty * item.packSize + item.pieceQty;
      const alreadyPacked = otherPackedMap.get(item.productId) || 0;
      const maxAvail = Math.max(0, totalLadi - alreadyPacked);
      const requested = Math.max(0, Math.min(maxAvail, mixBoxAllocations[item.productId] || 0));
      if (requested > 0) {
        packedComponents.push({
          productId: item.productId,
          productName: item.productName,
          pieceQty: requested,
          originalPiecePrice: Math.round(getEffectiveCartItemLadiPrice(item) * 100) / 100,
        });
      }
    });

    const totalPackedLadi = packedComponents.reduce((acc, i) => acc + i.pieceQty, 0);
    if (packedComponents.length === 0 || totalPackedLadi <= 0) {
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'बॉक्स में लड़ी चुनें' : 'Select Ladi for Box',
        message:
          lang === 'hi'
            ? 'मिक्स बॉक्स बनाने के लिए कम से कम 1 लड़ी चुनें।'
            : 'Please include at least 1 Ladi in the Mix Box.',
      });
      return;
    }

    const defaultSum = computeAllocationsDefaultSum(mixBoxAllocations);
    const parsedCustomRate = parseFloat(mixBoxCustomRateInput);
    const finalBoxAmount =
      !isNaN(parsedCustomRate) && parsedCustomRate >= 0
        ? Math.round(parsedCustomRate)
        : defaultSum;

    const cleanBoxName =
      mixBoxNameInput.trim() ||
      (mixBoxCategoryFilter !== 'all' ? `${mixBoxCategoryFilter} Mix` : 'Namkeen Mix');

    const chosenFreeProd = products.find(
      (p) => p.id === (mixBoxFreeProductIdInput || packedComponents[0].productId)
    );
    const hasBoxSchemeFree = mixBoxFreeQtyInput > 0 || mixBoxFreePouchQtyInput > 0;

    const newBoxGroup: MixBoxGroup = {
      id: editingMixBoxId || generateUniqueId('mixbox'),
      boxName: cleanBoxName,
      category: mixBoxCategoryFilter !== 'all' ? mixBoxCategoryFilter : undefined,
      boxQty: 1,
      targetLadiPerBox: parseInt(mixBoxTargetSizeInput) || totalPackedLadi,
      totalPackedLadi,
      freeLadiQty: mixBoxFreeQtyInput > 0 ? mixBoxFreeQtyInput : 0,
      freePouchQty: mixBoxFreePouchQtyInput > 0 ? mixBoxFreePouchQtyInput : undefined,
      freeProductId:
        hasBoxSchemeFree && chosenFreeProd ? chosenFreeProd.id : undefined,
      freeProductName:
        hasBoxSchemeFree && chosenFreeProd ? chosenFreeProd.name : undefined,
      calculatedAmount: defaultSum,
      customBoxAmount: finalBoxAmount,
      items: packedComponents,
    };

    if (editingMixBoxId) {
      setMixBoxes((prev) => prev.map((b) => (b.id === editingMixBoxId ? newBoxGroup : b)));
    } else {
      setMixBoxes((prev) => [...prev, newBoxGroup]);
    }

    setIsMixBoxModalOpen(false);
    setEditingMixBoxId(null);
    setSelectedBulkProductIds([]);

    showToast({
      type: 'success',
      title:
        lang === 'hi'
          ? `📦 1 Box ${cleanBoxName} (${totalPackedLadi} लड़ी) तैयार!`
          : `📦 Packed 1 Box ${cleanBoxName} (${totalPackedLadi} Ladi)!`,
      message:
        lang === 'hi'
          ? `इनवॉइस में 1 Box ${cleanBoxName} (₹${finalBoxAmount}${
              mixBoxFreeQtyInput > 0 ? ` • +${mixBoxFreeQtyInput} लड़ी फ्री` : ''
            }${
              mixBoxFreePouchQtyInput > 0 ? ` • +${mixBoxFreePouchQtyInput} पाउच फ्री` : ''
            }) दिखेगा और बाकी बची लड़ी अलग बिल होंगी।`
          : `Invoice will show 1 Box ${cleanBoxName} at ₹${finalBoxAmount} and bill remaining loose ladi separately.`,
    });
  };

  // Update Custom Box Rate directly inline from the Cart View
  const handleUpdateMixBoxCustomRate = (boxId: string, nextAmount: number) => {
    setMixBoxes((prev) =>
      prev.map((b) =>
        b.id === boxId ? { ...b, customBoxAmount: Math.max(0, Math.round(nextAmount)) } : b
      )
    );
  };

  // Unpack / Remove a Mix Box (items remain in cart as normal loose items)
  const handleRemoveMixBox = (boxId: string) => {
    const target = mixBoxes.find((b) => b.id === boxId);
    setMixBoxes((prev) => prev.filter((b) => b.id !== boxId));
    if (target) {
      showToast({
        type: 'info',
        title: lang === 'hi' ? 'मिक्स बॉक्स खोल दिया गया' : 'Mix Box Unpacked',
        message:
          lang === 'hi'
            ? `"${target.boxName}" की सभी लड़ी अब सामान्य आइटम की तरह अलग-अलग बिल होंगी।`
            : `Items from "${target.boxName}" are now billed individually.`,
        duration: 1800,
      });
    }
  };

  // Validation: Check if any item (plus whole-cart scheme & mix-box scheme free products) exceeds available stock
  const stockValidation = useMemo(() => {
    if (isOldPadBill) {
      return { isValid: true };
    }

    const extraFreeByProduct = new Map<string, number>();
    if (cartSchemeFreeQty > 0 && cartSchemeFreeProductId) {
      extraFreeByProduct.set(
        cartSchemeFreeProductId,
        (extraFreeByProduct.get(cartSchemeFreeProductId) || 0) + cartSchemeFreeQty
      );
    }
    mixBoxes.forEach((box) => {
      const fQty = box.freeLadiQty || 0;
      const fProdId = box.freeProductId || box.items[0]?.productId;
      if (fQty > 0 && fProdId) {
        extraFreeByProduct.set(fProdId, (extraFreeByProduct.get(fProdId) || 0) + fQty);
      }
    });

    for (const item of cart) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) continue;
      const extraSchemeFree = extraFreeByProduct.get(item.productId) || 0;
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

    // Also check if any free product is NOT in cart items
    for (const [freeProdId, freeQtyNeeded] of extraFreeByProduct.entries()) {
      if (!cart.some((c) => c.productId === freeProdId)) {
        const freeProd = products.find((p) => p.id === freeProdId);
        if (freeProd && freeQtyNeeded > freeProd.totalPieces) {
          const availableFormatted = formatStock(freeProd.totalPieces, freeProd.packSize, lang);
          return {
            isValid: false,
            failedItem: freeProd.name,
            requiredPieces: freeQtyNeeded,
            availablePieces: freeProd.totalPieces,
            availableFormatted,
          };
        }
      }
    }

    return { isValid: true };
  }, [cart, products, lang, isOldPadBill, cartSchemeFreeQty, cartSchemeFreeProductId, mixBoxes]);

  const subtotal = useMemo(() => {
    return calculateSubtotalWithMixBoxes(cart, mixBoxes);
  }, [cart, mixBoxes]);

  // Base total after regular discount, before Smart Settle waiver
  const baseTotalBeforeSmartWaiver = useMemo(() => {
    return Math.max(0, Math.round(subtotal - (discount || 0)));
  }, [subtotal, discount]);

  // Smart Settle disabled in Cart view
  const effectiveSmartWaiver = 0;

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
    const chosenFreeProd = products.find(
      (p) => p.id === (cartSchemeFreeProductId || cart[0]?.productId)
    );
    const chosenFreePouchProd = products.find(
      (p) =>
        p.id ===
        (cartSchemeFreePouchProductId ||
          cartSchemeFreeProductId ||
          cart[0]?.productId)
    );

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

      const normPadCust = normalizeForSpaceInsensitiveSearch(customerName.trim());
      const savedPadCust =
        normPadCust && normPadCust !== 'cashcustomer' && normPadCust !== 'cash'
          ? buildCustomerDirectory(bills).find(
              (c) => normalizeForSpaceInsensitiveSearch(c.name) === normPadCust
            )
          : undefined;
      const finalPadPhone = customerPhone.trim() || savedPadCust?.phone?.trim() || '';
      const finalPadAddress = customerAddress.trim() || savedPadCust?.address?.trim() || undefined;

      const newPadBill: Bill = {
        id: billId,
        billNumber: currentBillNumber,
        customerName: customerName.trim(),
        customerPhone: finalPadPhone,
        customerAddress: finalPadAddress,
        items: finalItems,
        mixBoxes: mixBoxes.length > 0 ? mixBoxes : undefined,
        subtotal: cart.length > 0 ? subtotal : baseTotalBeforeSmartWaiver,
        discount: cart.length > 0 ? (discount || 0) + effectiveSmartWaiver : effectiveSmartWaiver,
        totalAmount: effectivePadTotal,
        cartSchemeFreeQty: cartSchemeFreeQty > 0 ? cartSchemeFreeQty : undefined,
        cartSchemeFreeProductId:
          cartSchemeFreeQty > 0 && chosenFreeProd ? chosenFreeProd.id : undefined,
        cartSchemeFreeProductName:
          cartSchemeFreeQty > 0 && chosenFreeProd ? chosenFreeProd.name : undefined,
        cartSchemeFreePouchQty:
          cartSchemeFreePouchQty > 0 ? cartSchemeFreePouchQty : undefined,
        cartSchemeFreePouchProductId:
          cartSchemeFreePouchQty > 0 && chosenFreePouchProd
            ? chosenFreePouchProd.id
            : undefined,
        cartSchemeFreePouchProductName:
          cartSchemeFreePouchQty > 0 && chosenFreePouchProd
            ? chosenFreePouchProd.name
            : undefined,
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
      setMixBoxes([]);
      setCustomRateOpenMap({});
      setBoxStepperOpenMap({});
      setSelectedBulkProductIds([]);
      setIsBulkPriceModalOpen(false);
      setCartSchemeFreeQty(0);
      setCartSchemeFreePouchQty(0);
      setIsCartSchemeOpen(false);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setDiscount(0);
      setIsSmartSettleEnabled(false);
      setSmartSettleWaiver(0);
      setCustomPadBillNo('');
      setDirectPadTotal('');
      setAlreadyPaidOnPad('');
      setPadNotes('');
      setIsCartNoteOpen(false);
      setErrorMessage(null);
      setIsCartOpen(false);
      if (!customPadBillNo.trim()) {
        const nextInv = getNextInvoiceNumber(invoiceNumber);
        setInvoiceNumber(nextInv);
        saveNextInvoiceNumber(nextInv);
      }
      setIsEditingInvoiceNo(false);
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

    const normSaleCust = normalizeForSpaceInsensitiveSearch(finalCustomerName);
    const savedSaleCust =
      normSaleCust && normSaleCust !== 'cashcustomer' && normSaleCust !== 'cash'
        ? buildCustomerDirectory(bills).find(
            (c) => normalizeForSpaceInsensitiveSearch(c.name) === normSaleCust
          )
        : undefined;
    const finalSalePhone = customerPhone.trim() || savedSaleCust?.phone?.trim() || '';
    const finalSaleAddress = customerAddress.trim() || savedSaleCust?.address?.trim() || undefined;

    const newBill: Bill = {
      id: newBillId,
      billNumber: currentBillNumber,
      customerName: finalCustomerName,
      customerPhone: finalSalePhone,
      customerAddress: finalSaleAddress,
      items: [...cart],
      mixBoxes: mixBoxes.length > 0 ? mixBoxes : undefined,
      subtotal,
      discount: totalCombinedDiscount,
      totalAmount: grandTotal,
      cartSchemeFreeQty: cartSchemeFreeQty > 0 ? cartSchemeFreeQty : undefined,
      cartSchemeFreeProductId:
        cartSchemeFreeQty > 0 && chosenFreeProd ? chosenFreeProd.id : undefined,
      cartSchemeFreeProductName:
        cartSchemeFreeQty > 0 && chosenFreeProd ? chosenFreeProd.name : undefined,
      cartSchemeFreePouchQty:
        cartSchemeFreePouchQty > 0 ? cartSchemeFreePouchQty : undefined,
      cartSchemeFreePouchProductId:
        cartSchemeFreePouchQty > 0 && chosenFreePouchProd
          ? chosenFreePouchProd.id
          : undefined,
      cartSchemeFreePouchProductName:
        cartSchemeFreePouchQty > 0 && chosenFreePouchProd
          ? chosenFreePouchProd.name
          : undefined,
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
      padNotes: [padNotes.trim(), smartSettleLedgerNote].filter(Boolean).join(' • ') || undefined,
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
    setMixBoxes([]);
    setCustomRateOpenMap({});
    setBoxStepperOpenMap({});
    setSelectedBulkProductIds([]);
    setIsBulkPriceModalOpen(false);
    setCartSchemeFreeQty(0);
    setCartSchemeFreePouchQty(0);
    setIsCartSchemeOpen(false);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setDiscount(0);
    setPadNotes('');
    setIsCartNoteOpen(false);
    setPadBillDate(getTodayDateInput());
    setIsSmartSettleEnabled(false);
    setSmartSettleWaiver(0);
    setErrorMessage(null);
    setIsCartOpen(false);
    const nextInv = getNextInvoiceNumber(invoiceNumber);
    setInvoiceNumber(nextInv);
    saveNextInvoiceNumber(nextInv);
    setIsEditingInvoiceNo(false);
    try {
      localStorage.removeItem(CART_DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }

    // Open Success Modal (WhatsApp share, Print, PDF)
    onOpenSuccessModal(newBill);
  };

  // Compress captured/uploaded list image before sending to OCR
  const compressImageForCartList = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read image file'));
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        const img = new Image();
        img.onerror = () => resolve(dataUrl);
        img.onload = () => {
          try {
            const MAX_DIM = 1150;
            let { width, height } = img;
            if (width > MAX_DIM || height > MAX_DIM) {
              if (width > height) {
                height = Math.round((height * MAX_DIM) / width);
                width = MAX_DIM;
              } else {
                width = Math.round((width * MAX_DIM) / height);
                height = MAX_DIM;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(dataUrl);
              return;
            }
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', 0.8));
          } catch {
            resolve(dataUrl);
          }
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  };

  // Smart fallback matcher to find the best inventory product for a scanned item name
  const findBestInventoryMatchForScan = (
    rawName: string,
    matchedProductId?: string
  ): Product | undefined => {
    if (matchedProductId) {
      const byId = products.find((p) => p.id === matchedProductId);
      if (byId) return byId;
    }
    const cleanRaw = (rawName || '').trim().toLowerCase();
    if (!cleanRaw) return undefined;
    const normRaw = cleanRaw.replace(/[^a-z0-9\u0900-\u097F]/gi, '');
    if (!normRaw) return undefined;

    // 1. Exact space-insensitive match
    const exact = products.find((p) => {
      const n1 = p.name.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]/gi, '');
      const n2 = (p.hindiName || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F]/gi, '');
      return n1 === normRaw || (n2 && n2 === normRaw);
    });
    if (exact) return exact;

    // 2. Substring or token overlap match
    let bestProd: Product | undefined;
    let bestScore = 0;
    const rawTokens = cleanRaw.split(/\s+/).filter((t) => t.length >= 2);

    for (const p of products) {
      const pLower = p.name.toLowerCase();
      const hLower = (p.hindiName || '').toLowerCase();
      const pNorm = pLower.replace(/[^a-z0-9\u0900-\u097F]/gi, '');
      const hNorm = hLower.replace(/[^a-z0-9\u0900-\u097F]/gi, '');

      let score = 0;
      if (pNorm.includes(normRaw) || normRaw.includes(pNorm)) {
        score += 5;
      }
      if (hNorm && (hNorm.includes(normRaw) || normRaw.includes(hNorm))) {
        score += 5;
      }
      for (const tok of rawTokens) {
        if (pLower.includes(tok) || hLower.includes(tok)) {
          score += 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestProd = p;
      }
    }

    return bestScore >= 2 ? bestProd : undefined;
  };

  // Handle scanning an item list photo from Camera or Gallery Upload -> Adds items to Cart & Opens Cart
  const handleScanItemListFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setIsScanPopupOpen(false);
    if (!file) return;

    if (products.length === 0) {
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'इन्वेंटरी खाली है' : 'No Products in Inventory',
        message:
          lang === 'hi'
            ? 'पहले स्टॉक टैब में सामान जोड़ें ताकि लिस्ट के आइटम मैच हो सकें।'
            : 'Please add products in Inventory first so scanned items can be matched.',
      });
      return;
    }

    setIsScanningList(true);
    try {
      const compressedBase64 = await compressImageForCartList(file);
      const response = await fetch('/api/ocr-bill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: compressedBase64,
          mimeType: 'image/jpeg',
          mode: 'cart_list',
          catalogProducts: products.map((p) => ({
            id: p.id,
            name: p.name,
            hindiName: p.hindiName,
          })),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || data.error || 'Failed to scan item list');
      }

      const scannedItems: Array<{
        rawName?: string;
        productName?: string;
        matchedProductId?: string;
        cartonQty?: number;
        pieceQty?: number;
      }> = Array.isArray(data.items) ? data.items : [];

      if (scannedItems.length === 0) {
        showToast({
          type: 'warning',
          title: lang === 'hi' ? 'कोई आइटम नहीं मिला' : 'No Items Detected',
          message:
            lang === 'hi'
              ? 'फोटो में आइटम की लिस्ट साफ़ नहीं दिखी। कृपया साफ़ फोटो लेकर दोबारा कोशिश करें।'
              : 'Could not detect items in the image. Please try a clearer photo.',
        });
        setIsScanningList(false);
        return;
      }

      const nextCart = [...cart];
      const addedProductIds: string[] = [];
      const unmatchedNames: string[] = [];
      let addedItemsCount = 0;
      let addedTotalLadi = 0;

      scannedItems.forEach((sc) => {
        const rawLabel = (sc.rawName || sc.productName || '').trim();
        const matchedProd = findBestInventoryMatchForScan(rawLabel, sc.matchedProductId);
        if (!matchedProd) {
          if (rawLabel) unmatchedNames.push(rawLabel);
          return;
        }

        let cQty = Math.max(0, Math.round(Number(sc.cartonQty) || 0));
        let pQty = Math.max(0, Math.round(Number(sc.pieceQty) || 0));
        if (cQty === 0 && pQty === 0) {
          pQty = 1;
        }

        addedItemsCount += 1;
        addedTotalLadi += cQty * matchedProd.packSize + pQty;
        addedProductIds.push(matchedProd.id);

        const existingIdx = nextCart.findIndex((c) => c.productId === matchedProd.id);
        if (existingIdx > -1) {
          const existing = nextCart[existingIdx];
          const newCartonQty = existing.cartonQty + cQty;
          const newPieceQty = existing.pieceQty + pQty;
          const newTotalPieces = newCartonQty * existing.packSize + newPieceQty;
          nextCart[existingIdx] = {
            ...existing,
            cartonQty: newCartonQty,
            pieceQty: newPieceQty,
            totalPieces: newTotalPieces,
            totalAmount: calculateItemTotal(
              newCartonQty,
              newPieceQty,
              existing.cartonPrice,
              existing.piecePrice
            ),
          };
        } else {
          const totalPieces = cQty * matchedProd.packSize + pQty;
          nextCart.push({
            productId: matchedProd.id,
            productName: matchedProd.name,
            packSize: matchedProd.packSize,
            cartonQty: cQty,
            pieceQty: pQty,
            totalPieces,
            cartonPrice: matchedProd.salePriceCarton,
            piecePrice: matchedProd.salePricePiece,
            totalAmount: calculateItemTotal(
              cQty,
              pQty,
              matchedProd.salePriceCarton,
              matchedProd.salePricePiece
            ),
          });
        }
      });

      if (addedItemsCount === 0) {
        showToast({
          type: 'warning',
          title:
            lang === 'hi'
              ? 'लिस्ट के आइटम इन्वेंटरी में नहीं मिले'
              : 'No Matching Products in Inventory',
          message:
            unmatchedNames.length > 0
              ? lang === 'hi'
                ? `स्कैन हुए नाम (${unmatchedNames.slice(0, 4).join(', ')}) आपके स्टॉक आइटम से मैच नहीं हुए।`
                : `Scanned items (${unmatchedNames.slice(0, 4).join(', ')}) did not match your inventory.`
              : lang === 'hi'
              ? 'कोई मैचिंग आइटम नहीं मिला।'
              : 'Could not match scanned items with your inventory.',
        });
        setIsScanningList(false);
        return;
      }

      if (
        typeof data.customerName === 'string' &&
        data.customerName.trim() &&
        !customerName.trim()
      ) {
        setCustomerName(data.customerName.trim());
      }

      setCart(nextCart);
      if (!cartSchemeFreeProductId && addedProductIds.length > 0) {
        setCartSchemeFreeProductId(addedProductIds[0]);
      }
      setRecentlyAddedIds((prev) => [
        ...addedProductIds,
        ...prev.filter((id) => !addedProductIds.includes(id)),
      ]);
      setErrorMessage(null);

      // Automatically open Full-Page Cart View as requested!
      setIsCartOpen(true);

      showToast({
        type: 'success',
        title:
          lang === 'hi'
            ? `📸 ${addedItemsCount} आइटम (${addedTotalLadi} लड़ी) कार्ट में जुड़ गए!`
            : `📸 Added ${addedItemsCount} Scanned Items (${addedTotalLadi} Ladi) to Cart!`,
        message:
          unmatchedNames.length > 0
            ? lang === 'hi'
              ? `कार्ट खोल दिया गया है। (इन्वेंटरी में नहीं मिले: ${unmatchedNames.slice(0, 3).join(', ')})`
              : `Opened Cart view. (Unmatched: ${unmatchedNames.slice(0, 3).join(', ')})`
            : lang === 'hi'
            ? 'लिस्ट स्कैन होकर सभी आइटम कार्ट में जुड़ गए हैं।'
            : 'Scanned items added and Cart opened for review.',
        duration: 3200,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'लिस्ट स्कैन नहीं हो पाई' : 'Scan Failed',
        message:
          err?.message ||
          (lang === 'hi'
            ? 'फोटो स्कैन करने में समस्या आई। कृपया दोबारा कोशिश करें।'
            : 'Could not scan the item list image. Please try again.'),
      });
    } finally {
      setIsScanningList(false);
    }
  };

  return (
    <div className="space-y-3 pb-36">
      {/* Compact Top Header Bar with Sleek Mode Switcher (New Sale Bill vs Old Pad Udhar Bill) */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 shadow-2xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white shrink-0 whitespace-nowrap">
              {isOldPadBill
                ? lang === 'hi'
                  ? 'पैड उधार बिल'
                  : 'Pad Bill'
                : lang === 'hi'
                ? 'नया बिल'
                : 'New Bill'}
            </h2>
            {isEditingInvoiceNo ? (
              <div className="flex items-center gap-1 flex-wrap">
                <input
                  type="text"
                  value={invoiceNoDraft}
                  onChange={(e) => setInvoiceNoDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveInvoiceNo();
                    if (e.key === 'Escape') setIsEditingInvoiceNo(false);
                  }}
                  autoFocus
                  placeholder="INV-2026-D56"
                  className="w-32 bg-white dark:bg-slate-900 border border-emerald-400 dark:border-emerald-600 rounded-md px-2 py-0.5 text-[11px] font-black text-slate-900 dark:text-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveInvoiceNo}
                  className="px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center"
                  title={lang === 'hi' ? 'सेव करें' : 'Save'}
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingInvoiceNo(false)}
                  className="px-1.5 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-black flex items-center justify-center"
                  title={lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                >
                  <X className="w-3 h-3" />
                </button>
                {invoiceNoDraft.trim() && (
                  <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {lang === 'hi' ? 'अगला:' : 'Next:'} {getNextInvoiceNumber(invoiceNoDraft)}
                  </span>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={handleOpenEditInvoiceNo}
                className={`text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 whitespace-nowrap flex items-center gap-1 transition active:scale-95 ${
                  isOldPadBill
                    ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/70 border-amber-300 dark:border-amber-800 hover:bg-amber-100'
                    : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                }`}
                title={lang === 'hi' ? 'इनवॉइस नंबर बदलें (Click to Edit)' : 'Click to edit Invoice Number'}
              >
                <span>{currentBillNumber}</span>
                <Edit3 className="w-2.5 h-2.5 opacity-75" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Hidden file inputs for Camera Capture & Gallery Upload of Item Lists */}
            <input
              ref={listCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleScanItemListFile}
              className="hidden"
            />
            <input
              ref={listUploadInputRef}
              type="file"
              accept="image/*"
              onChange={handleScanItemListFile}
              className="hidden"
            />

            {/* Camera Icon with 2-Icon Popup (Camera & Upload) to Scan Item List into Cart */}
            <div className="relative">
              <button
                type="button"
                disabled={isScanningList}
                onClick={() => setIsScanPopupOpen((prev) => !prev)}
                className={`p-2 rounded-xl border transition active:scale-95 flex items-center justify-center shrink-0 ${
                  isScanPopupOpen || isScanningList
                    ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                    : 'bg-violet-50 dark:bg-violet-950/60 border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300 hover:bg-violet-100'
                }`}
                title={
                  lang === 'hi'
                    ? 'पर्ची / आइटम लिस्ट स्कैन करके कार्ट में जोड़ें'
                    : 'Scan item list photo into Cart'
                }
                aria-label="Scan item list"
              >
                {isScanningList ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4 shrink-0" />
                )}
              </button>

              {/* 2-Icon Popup: 1. Camera, 2. Upload */}
              <AnimatePresence>
                {isScanPopupOpen && (
                  <>
                    <div
                      onClick={() => setIsScanPopupOpen(false)}
                      className="fixed inset-0 z-40"
                    />
                    <motion.div
                      initial={{ opacity: 0, scale: 0.9, y: -6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.9, y: -6 }}
                      transition={{ duration: 0.15 }}
                      className="absolute right-0 mt-1.5 z-50 bg-white dark:bg-slate-900 border-2 border-violet-300 dark:border-violet-700 rounded-2xl shadow-2xl p-2 flex items-center gap-2 min-w-[176px]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setIsScanPopupOpen(false);
                          listCameraInputRef.current?.click();
                        }}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white flex flex-col items-center justify-center gap-1 shadow-xs active:scale-95 transition"
                        title={lang === 'hi' ? 'कैमरा से फोटो खींचें' : 'Take Photo with Camera'}
                      >
                        <Camera className="w-5 h-5" />
                        <span className="text-[10px] font-black whitespace-nowrap">
                          {lang === 'hi' ? 'कैमरा (Camera)' : 'Camera'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsScanPopupOpen(false);
                          listUploadInputRef.current?.click();
                        }}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex flex-col items-center justify-center gap-1 shadow-xs active:scale-95 transition"
                        title={lang === 'hi' ? 'गैलरी से फोटो अपलोड करें' : 'Upload Photo from Gallery'}
                      >
                        <Upload className="w-5 h-5" />
                        <span className="text-[10px] font-black whitespace-nowrap">
                          {lang === 'hi' ? 'अपलोड (Upload)' : 'Upload'}
                        </span>
                      </button>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => setShowTopUpiQr(!showTopUpiQr)}
              className={`px-2.5 py-1.5 rounded-xl border transition active:scale-95 flex items-center gap-1 text-xs font-extrabold shrink-0 whitespace-nowrap ${
                showTopUpiQr
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100'
              }`}
              title={lang === 'hi' ? 'UPI QR स्कैन पेमेंट दिखाएं' : 'Show UPI QR Scanner'}
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" />
              <span>UPI QR</span>
            </button>
          </div>
        </div>

        {/* Active Scanning Progress Banner when scanning an item list */}
        {isScanningList && (
          <div className="p-2.5 rounded-xl bg-violet-600 text-white flex items-center justify-between gap-2 shadow-sm animate-pulse">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span className="text-xs font-black">
                {lang === 'hi'
                  ? 'पर्ची / आइटम लिस्ट स्कैन हो रही है... कार्ट में जोड़ा जा रहा है'
                  : 'Scanning item list & adding items to Cart...'}
              </span>
            </div>
          </div>
        )}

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

            {/* Customer Name, Phone & Address */}
            <div className="space-y-2">
              <CustomerNameAutocomplete
                value={customerName}
                onChange={(val) => {
                  setCustomerName(val);
                  setErrorMessage(null);
                }}
                onSelectCustomer={(cust) => {
                  setCustomerName(cust.name);
                  if (cust.phone) {
                    setCustomerPhone(cust.phone);
                  }
                  if (cust.address) {
                    setCustomerAddress(cust.address);
                  }
                  setErrorMessage(null);
                }}
                placeholder={
                  lang === 'hi' ? 'ग्राहक का नाम (ज़रूरी) *' : 'Customer Name (Required) *'
                }
                lang={lang}
                bills={bills}
                iconClassName="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                inputClassName="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl pl-8 pr-6 py-2 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-600"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="tel"
                    placeholder={lang === 'hi' ? 'मोबाइल नंबर (Contact)' : 'Contact Number'}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-600"
                  />
                </div>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    placeholder={lang === 'hi' ? 'ग्राहक का पता (Address)' : 'Customer Address'}
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-600"
                  />
                </div>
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
                          if (cartItem.pieceQty > 0) {
                            const nextPiece = cartItem.pieceQty - 1;
                            if (nextPiece <= 0 && cartItem.cartonQty <= 0) {
                              handleRemoveFromCart(product.id);
                            } else {
                              handleUpdateItemQty(product.id, cartItem.cartonQty, nextPiece);
                            }
                          } else if (cartItem.cartonQty > 0) {
                            const nextCarton = cartItem.cartonQty - 1;
                            const nextPiece = Math.max(0, product.packSize - 1);
                            if (nextCarton <= 0 && nextPiece <= 0) {
                              handleRemoveFromCart(product.id);
                            } else {
                              handleUpdateItemQty(product.id, nextCarton, nextPiece);
                            }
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
                    {/* Full-Page Cart Header (Clean Single-Line Arrangement, Never Wraps) */}
                    <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={handleCloseCart}
                          className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition flex items-center justify-center shrink-0 active:scale-95"
                          title={lang === 'hi' ? 'वापस बिलिंग लिस्ट पर जाएं' : 'Back to Billing List'}
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                            {lang === 'hi' ? 'बिल कार्ट' : 'Bill Cart'}
                          </h3>
                          {cart.length > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-black whitespace-nowrap shrink-0">
                              {cart.length} {lang === 'hi' ? 'आइटम' : 'Items'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {/* Compact Search Icon in Cart Header (Takes minimal space, opens inline quick add bar) */}
                        <button
                          type="button"
                          onClick={() => {
                            const next = !isCartSearchOpen;
                            setIsCartSearchOpen(next);
                            if (next) {
                              window.setTimeout(() => cartSearchInputRef.current?.focus(), 60);
                            } else {
                              setCartSearchQuery('');
                            }
                          }}
                          className={`w-8 h-8 rounded-xl border transition flex items-center justify-center shrink-0 active:scale-95 ${
                            isCartSearchOpen
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-slate-700'
                          }`}
                          title={
                            lang === 'hi'
                              ? 'कार्ट में नया आइटम खोजें व जोड़ें'
                              : 'Search & add item to cart'
                          }
                          aria-label="Search item to add to cart"
                        >
                          <Search className="w-4 h-4" />
                        </button>

                        {cart.length > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={handleSaveCurrentCartAsPreset}
                              className="px-2 py-1.5 rounded-lg bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/70 dark:border-violet-800 hover:bg-violet-100 text-[11px] font-extrabold transition flex items-center gap-1 whitespace-nowrap shrink-0"
                              title={
                                lang === 'hi'
                                  ? 'इस कार्ट को प्रीसेट के रूप में सेव करें'
                                  : 'Save current cart as a 1-click preset'
                              }
                            >
                              <Layers className="w-3.5 h-3.5 shrink-0" />
                              <span>{lang === 'hi' ? 'प्रीसेट' : 'Preset'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCart([]);
                                setMixBoxes([]);
                                setCustomRateOpenMap({});
                                setBoxStepperOpenMap({});
                                setSelectedBulkProductIds([]);
                                setIsBulkPriceModalOpen(false);
                                setIsSmartSettleEnabled(false);
                                setSmartSettleWaiver(0);
                                setCartSchemeFreeQty(0);
                                setCartSchemeFreePouchQty(0);
                                setIsCartSchemeOpen(false);
                                setPadNotes('');
                                setIsCartNoteOpen(false);
                                try {
                                  localStorage.removeItem(CART_DRAFT_STORAGE_KEY);
                                } catch {
                                  // ignore
                                }
                              }}
                              className="px-2 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-[11px] font-extrabold transition whitespace-nowrap shrink-0"
                            >
                              {lang === 'hi' ? 'साफ़ करें' : 'Clear'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Compact Inline Product Search Drawer inside Cart (Only visible when search icon is tapped) */}
                    {isCartSearchOpen && (
                      <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 shrink-0 space-y-2 animate-in fade-in">
                        <div className="relative flex items-center gap-1.5">
                          <div className="relative flex-1">
                            <Search className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              ref={cartSearchInputRef}
                              type="text"
                              value={cartSearchQuery}
                              onChange={(e) => setCartSearchQuery(e.target.value)}
                              placeholder={
                                lang === 'hi'
                                  ? 'आइटम का नाम लिखें और कार्ट में जोड़ें...'
                                  : 'Search item name to add to cart...'
                              }
                              className="w-full bg-white dark:bg-slate-900 border border-emerald-400 dark:border-emerald-600 rounded-xl pl-8 pr-7 py-1.5 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
                            />
                            {cartSearchQuery && (
                              <button
                                type="button"
                                onClick={() => setCartSearchQuery('')}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setIsCartSearchOpen(false);
                              setCartSearchQuery('');
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-extrabold shrink-0"
                          >
                            {lang === 'hi' ? 'बंद' : 'Close'}
                          </button>
                        </div>

                        {/* Quick Matching Products Results */}
                        <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                          {(() => {
                            const inCartSet = new Set(cart.map((c) => c.productId));
                            const matching = products
                              .filter((p) =>
                                cartSearchQuery.trim()
                                  ? matchesSpaceInsensitive(
                                      cartSearchQuery,
                                      p.name,
                                      p.hindiName,
                                      p.category,
                                      p.barcode
                                    )
                                  : !inCartSet.has(p.id)
                              )
                              .sort((a, b) => {
                                const aIn = inCartSet.has(a.id) ? 1 : 0;
                                const bIn = inCartSet.has(b.id) ? 1 : 0;
                                if (aIn !== bIn) return aIn - bIn;
                                return a.name.localeCompare(b.name);
                              })
                              .slice(0, 8);

                            if (matching.length === 0) {
                              return (
                                <div className="p-3 text-center text-[11px] text-slate-400 font-semibold">
                                  {lang === 'hi'
                                    ? 'कोई मैचिंग आइटम नहीं मिला'
                                    : 'No matching products found'}
                                </div>
                              );
                            }

                            return matching.map((prod) => {
                              const cartEntry = cart.find((c) => c.productId === prod.id);
                              return (
                                <div
                                  key={prod.id}
                                  className="px-2.5 py-2 flex items-center justify-between gap-2 hover:bg-emerald-50/40 dark:hover:bg-slate-800/70 transition"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug break-words">
                                        {prod.name}
                                      </span>
                                      {cartEntry && (
                                        <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[9px] font-black">
                                          {cartEntry.cartonQty > 0 ? `${cartEntry.cartonQty}B ` : ''}
                                          {cartEntry.pieceQty}L in Cart
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                      ₹{prod.salePricePiece}/Ladi • ₹{prod.salePriceCarton}/Box • Stock:{' '}
                                      {prod.totalPieces} Ladi
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleAddToCart(prod)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black flex items-center gap-0.5 shadow-2xs active:scale-95 transition"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>1 Ladi</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleAddBoxToCart(prod)}
                                      className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black flex items-center gap-0.5 shadow-2xs active:scale-95 transition"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>1 Box</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    )}

                    {/* Sleek Total Ladi Summary & Category Bar */}
                    {cart.length > 0 && (
                      <div className="px-3.5 py-2 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200/80 dark:border-emerald-800/60 shrink-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-extrabold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                              {lang === 'hi' ? 'कुल लड़ी:' : 'Total Ladi:'}
                            </span>
                            {totalCombinedFreeLadi > 0 || totalCombinedFreePouch > 0 ? (
                              <span className="font-black text-xs text-emerald-900 dark:text-emerald-200 bg-white dark:bg-slate-900 px-2.5 py-0.5 rounded-lg border border-emerald-300 dark:border-emerald-700 shadow-2xs">
                                {totalCartBilledLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                                {totalCombinedFreeLadi > 0 && (
                                  <span className="text-orange-600 dark:text-orange-400">
                                    {' '}
                                    + {totalCombinedFreeLadi} {lang === 'hi' ? 'लड़ी फ्री' : 'Ladi Free'}
                                  </span>
                                )}
                                {totalCombinedFreePouch > 0 && (
                                  <span className="text-amber-600 dark:text-amber-400">
                                    {' '}
                                    + {totalCombinedFreePouch} {lang === 'hi' ? 'पाउच फ्री' : 'Pouch Free'}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="font-black text-xs text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900 px-2.5 py-0.5 rounded-lg border border-emerald-300 dark:border-emerald-700 shadow-2xs">
                                {totalCartBoxes > 0
                                  ? `${totalCartBoxes} Box${
                                      totalCartLooseLadi > 0 ? ` + ${totalCartLooseLadi} Ladi` : ''
                                    } = ${totalCartBilledLadi} ${lang === 'hi' ? 'लड़ी' : 'Ladi'}`
                                  : `${totalCartBilledLadi} ${lang === 'hi' ? 'लड़ी' : 'Ladi'}`}
                              </span>
                            )}
                          </div>

                          {/* 1-Tap Pack Mix Box Launcher Button */}
                          <button
                            type="button"
                            onClick={() => handleOpenMixBoxModal()}
                            className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-black shadow-2xs flex items-center gap-1 shrink-0 transition active:scale-95 whitespace-nowrap"
                          >
                            <Package className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'hi' ? '📦 Mix Box बनाएं' : '📦 Pack Mix Box'}
                            </span>
                          </button>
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

                          {selectedBulkProductIds.length > 0 ? (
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
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-black border transition whitespace-nowrap ${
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
                          ) : (
                            <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0 hidden sm:inline">
                              {lang === 'hi' ? 'सिलेक्ट: आइटम दबाकर रखें' : 'Hold item to select'}
                            </span>
                          )}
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
                          {/* PACKED MIX BOXES SECTION (Consolidated as '1 Box Namkeen Mix (ItemA 5, ItemB 5...)' on Invoice & PDF!) */}
                          {mixBoxes.length > 0 && (
                            <div className="rounded-xl border-2 border-violet-300 dark:border-violet-700 bg-violet-50/60 dark:bg-violet-950/30 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <Package className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                                  <span className="text-xs font-black text-violet-950 dark:text-violet-200 truncate">
                                    {lang === 'hi'
                                      ? `इनवॉइस मिक्स बॉक्स (${mixBoxes.length} Box)`
                                      : `Packed Mix Boxes on Invoice (${mixBoxes.length})`}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleOpenMixBoxModal()}
                                  className="px-2 py-0.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-black flex items-center gap-1 shrink-0 transition"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>{lang === 'hi' ? 'नया Box' : 'Add Box'}</span>
                                </button>
                              </div>

                              <div className="space-y-2">
                                {mixBoxes.map((box) => {
                                  const boxPackedLadi = box.items.reduce(
                                    (acc, i) => acc + i.pieceQty,
                                    0
                                  );
                                  const autoSum = Math.round(
                                    box.items.reduce(
                                      (acc, i) => acc + i.pieceQty * i.originalPiecePrice,
                                      0
                                    )
                                  );

                                  const isBoxExpanded = Boolean(expandedMixBoxIds[box.id]);

                                  return (
                                    <div
                                      key={box.id}
                                      className="rounded-xl bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-800 p-2.5 space-y-2 shadow-2xs"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0 flex-1">
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[10px] font-black">
                                              1 Box
                                            </span>
                                            <h4 className="font-black text-xs text-slate-900 dark:text-white">
                                              {box.boxName}
                                            </h4>
                                            <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300">
                                              {boxPackedLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                                            </span>
                                            {(box.freeLadiQty || 0) > 0 && (
                                              <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-orange-500 text-white">
                                                +{box.freeLadiQty} {lang === 'hi' ? 'लड़ी फ्री' : 'Ladi Free'}
                                              </span>
                                            )}
                                            {(box.freePouchQty || 0) > 0 && (
                                              <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-amber-500 text-white">
                                                +{box.freePouchQty} {lang === 'hi' ? 'पाउच फ्री' : 'Pouch Free'}
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-1 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedMixBoxIds((prev) => ({
                                                ...prev,
                                                [box.id]: !prev[box.id],
                                              }))
                                            }
                                            className={`p-1.5 rounded-lg border transition flex items-center justify-center ${
                                              isBoxExpanded
                                                ? 'bg-violet-600 text-white border-violet-600'
                                                : 'bg-violet-50 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-700 hover:bg-violet-100'
                                            }`}
                                            title={
                                              isBoxExpanded
                                                ? lang === 'hi'
                                                  ? 'बॉक्स के आइटम छुपाएं'
                                                  : 'Hide packed items'
                                                : lang === 'hi'
                                                ? 'बॉक्स में क्या-क्या है देखें'
                                                : 'View packed items in box'
                                            }
                                            aria-label="View items in Mix Box"
                                          >
                                            {isBoxExpanded ? (
                                              <EyeOff className="w-3.5 h-3.5" />
                                            ) : (
                                              <Eye className="w-3.5 h-3.5" />
                                            )}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleOpenMixBoxModal({ editBox: box })
                                            }
                                            className="px-2 py-1 rounded-lg bg-violet-50 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-700 text-[10px] font-extrabold hover:bg-violet-100 transition"
                                          >
                                            {lang === 'hi' ? 'बदलें' : 'Edit'}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveMixBox(box.id)}
                                            className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[10px] font-extrabold hover:bg-rose-100 transition"
                                            title={
                                              lang === 'hi'
                                                ? 'बॉक्स खोलें (अलग-अलग बिल करें)'
                                                : 'Unpack box'
                                            }
                                          >
                                            {lang === 'hi' ? 'खोलें' : 'Unpack'}
                                          </button>
                                        </div>
                                      </div>

                                      {/* Packed Items Preview (Only shown when Eye icon is toggled!) */}
                                      {isBoxExpanded && (
                                        <div className="rounded-lg bg-violet-50/80 dark:bg-violet-950/40 border border-violet-200/80 dark:border-violet-800/70 px-2.5 py-2 space-y-1">
                                          <div className="text-[10px] font-black text-violet-800 dark:text-violet-300 flex items-center justify-between">
                                            <span>
                                              {lang === 'hi'
                                                ? `बॉक्स में पैक आइटम (${box.items.length}):`
                                                : `Packed Items (${box.items.length}):`}
                                            </span>
                                            <span>{boxPackedLadi} Ladi</span>
                                          </div>
                                          <div className="flex flex-wrap gap-1">
                                            {box.items.map((comp) => (
                                              <span
                                                key={comp.productId}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-700 text-[10px] font-bold text-slate-800 dark:text-slate-200"
                                              >
                                                <span>{comp.productName}</span>
                                                <span className="font-black text-violet-700 dark:text-violet-300">
                                                  ×{comp.pieceQty}L
                                                </span>
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      )}

                                      {/* Custom Box Rate inline editor */}
                                      <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                                        <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                          {lang === 'hi'
                                            ? `आइटम जोड़: ₹${autoSum.toLocaleString('en-IN')}`
                                            : `Items Sum: ₹${autoSum.toLocaleString('en-IN')}`}
                                          {box.customBoxAmount !== autoSum && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleUpdateMixBoxCustomRate(box.id, autoSum)
                                              }
                                              className="ml-1.5 text-violet-600 dark:text-violet-400 font-extrabold underline"
                                            >
                                              {lang === 'hi' ? 'रीसेट' : 'Reset'}
                                            </button>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-1.5">
                                          <span className="text-[10px] font-extrabold text-violet-800 dark:text-violet-300">
                                            {lang === 'hi' ? 'बॉक्स रेट ₹:' : 'Box Rate ₹:'}
                                          </span>
                                          <input
                                            type="number"
                                            min="0"
                                            value={
                                              box.customBoxAmount === 0
                                                ? ''
                                                : box.customBoxAmount
                                            }
                                            placeholder="0"
                                            onChange={(e) =>
                                              handleUpdateMixBoxCustomRate(
                                                box.id,
                                                parseFloat(e.target.value) || 0
                                              )
                                            }
                                            className="w-24 bg-violet-50/70 dark:bg-slate-800 border border-violet-300 dark:border-violet-700 rounded-lg px-2 py-1 text-xs font-black text-right text-violet-900 dark:text-violet-200 focus:outline-none focus:border-violet-600"
                                          />
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Cart Items List: Hides items 100% packed inside Mix Boxes so unpacked loose items are clearly visible! */}
                          {(() => {
                            const visibleLooseCount = cart.filter((it) => {
                              const tot = it.cartonQty * it.packSize + it.pieceQty;
                              const packed = Math.min(
                                tot,
                                packedLadiByProductMap.get(it.productId) || 0
                              );
                              return tot - packed > 0;
                            }).length;

                            if (mixBoxes.length > 0 && visibleLooseCount === 0) {
                              return (
                                <div className="rounded-xl border border-dashed border-violet-300 dark:border-violet-700/80 bg-violet-50/40 dark:bg-violet-950/20 px-3 py-2 text-center text-[11px] font-bold text-violet-700 dark:text-violet-300">
                                  {lang === 'hi'
                                    ? 'सभी आइटम ऊपर Mix Box में पैक हैं (बॉक्स के अंदर देखने के लिए 👁️ आइकन दबाएं)'
                                    : 'All cart items are packed in Mix Box(es) above (tap 👁️ on a box to inspect)'}
                                </div>
                              );
                            }
                            return null;
                          })()}
                          <div className="space-y-2">
                            {cart.map((item) => {
                              const product = products.find((p) => p.id === item.productId);
                              const availablePieces = product ? product.totalPieces : 0;
                              const extraFreeForThisItem =
                                (cartSchemeFreeQty > 0 && cartSchemeFreeProductId === item.productId
                                  ? cartSchemeFreeQty
                                  : 0) +
                                mixBoxes.reduce((acc, b) => {
                                  const fQty = b.freeLadiQty || 0;
                                  const fProd = b.freeProductId || b.items[0]?.productId;
                                  return fQty > 0 && fProd === item.productId ? acc + fQty : acc;
                                }, 0);
                              const itemTotalLadi =
                                item.cartonQty * item.packSize + item.pieceQty;
                              const packedInMixBoxLadi = Math.min(
                                itemTotalLadi,
                                packedLadiByProductMap.get(item.productId) || 0
                              );
                              const looseUnpackedLadi = Math.max(
                                0,
                                itemTotalLadi - packedInMixBoxLadi
                              );

                              // Only hide items that are genuinely packed inside Mix Boxes (never hide 0-qty items mid-edit!)
                              if (packedInMixBoxLadi > 0 && looseUnpackedLadi <= 0) {
                                return null;
                              }

                              const looseUnpackedAmount = Math.round(
                                looseUnpackedLadi * getEffectiveCartItemLadiPrice(item)
                              );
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
                              const isBoxOpen =
                                item.cartonQty > 0 || Boolean(boxStepperOpenMap[item.productId]);
                              const isBulkSelected = selectedBulkProductIds.includes(item.productId);
                              const isPressingThis = pressingProductId === item.productId;
                              const displayedLoosePieceQty =
                                item.cartonQty === 0 && packedInMixBoxLadi > 0
                                  ? looseUnpackedLadi
                                  : item.pieceQty;
                              const ladiRowTotal =
                                item.cartonQty === 0 && packedInMixBoxLadi > 0
                                  ? Math.round(displayedLoosePieceQty * item.piecePrice)
                                  : Math.round(item.pieceQty * item.piecePrice);
                              const boxRowTotal = Math.round(item.cartonQty * item.cartonPrice);

                              return (
                                <div
                                  key={item.productId}
                                  onPointerDown={(e) => startItemLongPress(item.productId, e)}
                                  onPointerMove={handleItemPointerMove}
                                  onPointerUp={cancelItemLongPress}
                                  onPointerCancel={cancelItemLongPress}
                                  onContextMenu={(e) => e.preventDefault()}
                                  onClick={(e) => {
                                    if (longPressTriggeredRef.current) {
                                      longPressTriggeredRef.current = false;
                                      e.preventDefault();
                                      e.stopPropagation();
                                      return;
                                    }
                                    const targetEl = e.target as HTMLElement | null;
                                    if (
                                      targetEl &&
                                      (targetEl.tagName === 'INPUT' ||
                                        targetEl.tagName === 'SELECT')
                                    ) {
                                      return;
                                    }
                                    if (selectedBulkProductIds.length > 0) {
                                      handleToggleBulkSelectProduct(item.productId);
                                    }
                                  }}
                                  className={`rounded-xl border p-2.5 transition-all duration-150 select-none cursor-pointer ${
                                    isPressingThis ? 'scale-[0.985] ring-2 ring-indigo-400/60' : ''
                                  } ${
                                    isExceeded
                                      ? 'border-rose-400 bg-rose-50/40 dark:bg-rose-950/30'
                                      : isBulkSelected
                                      ? 'border-2 border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 shadow-2xs'
                                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/50'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                      {/* Product Image Only on Left (with clean selection checkmark overlay when selected) */}
                                      <div className="relative shrink-0">
                                        {product?.image ? (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              if (longPressTriggeredRef.current) {
                                                longPressTriggeredRef.current = false;
                                                return;
                                              }
                                              if (selectedBulkProductIds.length > 0) {
                                                handleToggleBulkSelectProduct(item.productId);
                                                return;
                                              }
                                              setViewerProduct(product);
                                            }}
                                            className={`w-11 h-11 rounded-xl overflow-hidden border-2 bg-white shrink-0 relative group shadow-2xs transition ${
                                              isBulkSelected
                                                ? 'border-indigo-600 dark:border-indigo-400'
                                                : 'border-emerald-400 dark:border-emerald-600'
                                            }`}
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
                                        ) : (
                                          <div
                                            className={`w-11 h-11 rounded-xl border-2 flex items-center justify-center shrink-0 transition ${
                                              isBulkSelected
                                                ? 'bg-indigo-600/15 border-indigo-500 text-indigo-400'
                                                : 'bg-slate-200/70 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                                            }`}
                                          >
                                            <Package className="w-5 h-5" />
                                          </div>
                                        )}

                                        {isBulkSelected && (
                                          <span className="w-4.5 h-4.5 rounded-full bg-indigo-600 text-white border-2 border-white dark:border-slate-900 flex items-center justify-center absolute -top-1.5 -right-1.5 shadow-xs pointer-events-none">
                                            <Check className="w-2.5 h-2.5 stroke-[3.5]" />
                                          </span>
                                        )}
                                      </div>

                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white leading-snug break-words">
                                            {item.productName}
                                          </h4>
                                          {product?.category && (
                                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                              {product.category}
                                            </span>
                                          )}
                                        </div>

                                        {packedInMixBoxLadi > 0 && (
                                          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                            <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-950/80 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                                              {lang === 'hi'
                                                ? `📦 +${packedInMixBoxLadi} लड़ी Box में • अलग: ${looseUnpackedLadi} लड़ी (₹${looseUnpackedAmount})`
                                                : `📦 +${packedInMixBoxLadi}L in Box • Loose: ${looseUnpackedLadi}L (₹${looseUnpackedAmount})`}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                      {/* On-Demand Box Option Button (Hidden when Box is already open; keeps Ladi-first layout clean!) */}
                                      {!isBoxOpen && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setBoxStepperOpenMap((prev) => ({
                                              ...prev,
                                              [item.productId]: true,
                                            }));
                                          }}
                                          className="px-2 py-1 rounded-lg text-[10px] font-extrabold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-700 transition flex items-center gap-0.5 whitespace-nowrap"
                                          title={
                                            lang === 'hi'
                                              ? `बॉक्स जोड़ें (1 Box = ${item.packSize} लड़ी)`
                                              : `Add Box (1 Box = ${item.packSize} Ladi)`
                                          }
                                        >
                                          <Plus className="w-2.5 h-2.5" />
                                          <span>Box</span>
                                        </button>
                                      )}

                                      {/* Optional Custom Rate Button */}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setCustomRateOpenMap((prev) => ({
                                            ...prev,
                                            [item.productId]: !isCustomRateOpen,
                                          }));
                                        }}
                                        className={`px-2 py-1 rounded-lg text-[10px] font-extrabold flex items-center gap-1 border transition whitespace-nowrap ${
                                          isCustomRateOpen || isCustomRateProduct
                                            ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-blue-300'
                                        }`}
                                      >
                                        <Tag className="w-3 h-3" />
                                        <span>
                                          {isCustomRateProduct
                                            ? lang === 'hi'
                                              ? 'कस्टम'
                                              : 'Custom'
                                            : lang === 'hi'
                                            ? 'रेट'
                                            : 'Rate'}
                                        </span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (packedInMixBoxLadi > 0) {
                                            // Keep only packed Mix Box portion, remove unpacked loose portion cleanly
                                            handleUpdateItemQty(
                                              item.productId,
                                              0,
                                              packedInMixBoxLadi
                                            );
                                            showToast({
                                              type: 'info',
                                              title:
                                                lang === 'hi'
                                                  ? 'खुली लड़ी हटाई गई'
                                                  : 'Removed Unpacked Loose Qty',
                                              message: `${item.productName} (${packedInMixBoxLadi} Ladi Mix Box में सुरक्षित)`,
                                              duration: 1500,
                                              groupKey: 'cart-qty',
                                            });
                                          } else {
                                            handleRemoveFromCart(item.productId);
                                          }
                                        }}
                                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Full-Width Stacked Quantity Rows (Never overlaps on mobile!): Left = Ladi Qty @price | Middle = Counter [- qty +] | Right = Total ₹ */}
                                  <div className="mt-2 space-y-1.5">
                                    {/* Primary Ladi Qty Row */}
                                    <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                                      {/* Left: Ladi Qty @price */}
                                      <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                                        <span className="text-[11px] font-black text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                                          {lang === 'hi' ? 'लड़ी (Ladi)' : 'Ladi Qty'}
                                        </span>
                                        <span
                                          className={`text-[11px] font-bold whitespace-nowrap ${
                                            product && item.piecePrice !== product.salePricePiece
                                              ? 'text-blue-600 dark:text-blue-400 font-black'
                                              : 'text-slate-400 dark:text-slate-500'
                                          }`}
                                        >
                                          @₹{item.piecePrice}
                                        </span>
                                      </div>

                                      {/* Middle: Counter [-  qty  +] */}
                                      <div
                                        onClick={(e) => e.stopPropagation()}
                                        className="flex items-center gap-1.5 shrink-0"
                                      >
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            const minFloor =
                                              item.cartonQty === 0 ? packedInMixBoxLadi : 0;
                                            const nextPiece = Math.max(minFloor, item.pieceQty - 1);
                                            if (
                                              packedInMixBoxLadi === 0 &&
                                              nextPiece <= 0 &&
                                              item.cartonQty <= 0
                                            ) {
                                              handleRemoveFromCart(item.productId);
                                            } else {
                                              handleUpdateItemQty(
                                                item.productId,
                                                item.cartonQty,
                                                nextPiece
                                              );
                                            }
                                          }}
                                          className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 font-black text-slate-700 dark:text-slate-200 flex items-center justify-center text-sm active:scale-95"
                                        >
                                          -
                                        </button>
                                        <input
                                          type="number"
                                          min="0"
                                          value={
                                            displayedLoosePieceQty === 0
                                              ? ''
                                              : displayedLoosePieceQty
                                          }
                                          placeholder="0"
                                          onClick={(e) => e.stopPropagation()}
                                          onChange={(e) => {
                                            const rawVal = Math.max(
                                              0,
                                              parseInt(e.target.value) || 0
                                            );
                                            const nextPiece =
                                              item.cartonQty === 0 && packedInMixBoxLadi > 0
                                                ? packedInMixBoxLadi + rawVal
                                                : rawVal;
                                            handleUpdateItemQty(
                                              item.productId,
                                              item.cartonQty,
                                              nextPiece
                                            );
                                          }}
                                          onBlur={() => {
                                            if (item.cartonQty <= 0 && item.pieceQty <= 0) {
                                              handleRemoveFromCart(item.productId);
                                            }
                                          }}
                                          className="w-12 text-center font-black text-sm bg-emerald-50/70 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 rounded-lg py-0.5 text-emerald-900 dark:text-emerald-200 focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleUpdateItemQty(
                                              item.productId,
                                              item.cartonQty,
                                              item.pieceQty + 1
                                            );
                                          }}
                                          className="w-7 h-7 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-black text-white flex items-center justify-center text-sm active:scale-95 shadow-2xs"
                                        >
                                          +
                                        </button>
                                      </div>

                                      {/* Right: Total Amount for Ladi */}
                                      <div className="min-w-[54px] text-right shrink-0">
                                        <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white whitespace-nowrap">
                                          ₹{ladiRowTotal.toLocaleString('en-IN')}
                                        </span>
                                      </div>
                                    </div>

                                    {/* On-Demand Box Qty Row (Stacked full-width below Ladi row so it NEVER overlaps!) */}
                                    {isBoxOpen && (
                                      <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800/70 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                                        {/* Left: Box (packSize L) @price */}
                                        <div className="flex items-center gap-1 min-w-0 shrink-0">
                                          <span className="text-[11px] font-black text-blue-800 dark:text-blue-300 whitespace-nowrap">
                                            Box ({item.packSize}L)
                                          </span>
                                          <span
                                            className={`text-[10px] font-bold whitespace-nowrap ${
                                              product && item.cartonPrice !== product.salePriceCarton
                                                ? 'text-blue-600 dark:text-blue-400 font-black'
                                                : 'text-slate-400 dark:text-slate-500'
                                            }`}
                                          >
                                            @₹{item.cartonPrice}
                                          </span>
                                        </div>

                                        {/* Middle: Box Counter [-  qty  +] */}
                                        <div
                                          onClick={(e) => e.stopPropagation()}
                                          className="flex items-center gap-1.5 shrink-0"
                                        >
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              const nextBox = Math.max(0, item.cartonQty - 1);
                                              if (
                                                packedInMixBoxLadi === 0 &&
                                                nextBox <= 0 &&
                                                item.pieceQty <= 0
                                              ) {
                                                handleRemoveFromCart(item.productId);
                                              } else {
                                                handleUpdateItemQty(
                                                  item.productId,
                                                  nextBox,
                                                  item.pieceQty
                                                );
                                                if (nextBox === 0) {
                                                  setBoxStepperOpenMap((prev) => ({
                                                    ...prev,
                                                    [item.productId]: false,
                                                  }));
                                                }
                                              }
                                            }}
                                            className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 font-black text-slate-700 dark:text-slate-200 flex items-center justify-center text-sm active:scale-95"
                                          >
                                            -
                                          </button>
                                          <input
                                            type="number"
                                            min="0"
                                            value={item.cartonQty === 0 ? '' : item.cartonQty}
                                            placeholder="0"
                                            onClick={(e) => e.stopPropagation()}
                                            onChange={(e) =>
                                              handleUpdateItemQty(
                                                item.productId,
                                                parseInt(e.target.value) || 0,
                                                item.pieceQty
                                              )
                                            }
                                            className="w-12 text-center font-black text-sm bg-blue-50/60 dark:bg-slate-800 border border-blue-200 dark:border-blue-800 rounded-lg py-0.5 text-slate-900 dark:text-white focus:outline-none"
                                          />
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleUpdateItemQty(
                                                item.productId,
                                                item.cartonQty + 1,
                                                item.pieceQty
                                              );
                                            }}
                                            className="w-7 h-7 rounded-lg bg-blue-600 hover:bg-blue-500 font-black text-white flex items-center justify-center text-sm active:scale-95 shadow-2xs"
                                          >
                                            +
                                          </button>
                                        </div>

                                        {/* Right: Box Total + Hide Box button */}
                                        <div className="min-w-[54px] flex items-center justify-end gap-1 shrink-0">
                                          <span className="text-xs sm:text-sm font-black text-blue-700 dark:text-blue-300 whitespace-nowrap">
                                            ₹{boxRowTotal.toLocaleString('en-IN')}
                                          </span>
                                          {item.cartonQty === 0 && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setBoxStepperOpenMap((prev) => ({
                                                  ...prev,
                                                  [item.productId]: false,
                                                }));
                                              }}
                                              className="p-1 text-slate-400 hover:text-slate-600 rounded"
                                              title={lang === 'hi' ? 'Box छुपाएं' : 'Hide Box'}
                                            >
                                              <X className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  {/* Expandable Panel: Custom Price for Box and Ladi (Hidden by default!) */}
                                  {isCustomRateOpen && (
                                    <div
                                      onClick={(e) => e.stopPropagation()}
                                      className="mt-2 p-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 space-y-1.5"
                                    >
                                      <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-black text-blue-800 dark:text-blue-300">
                                          {lang === 'hi'
                                            ? '🏷️ इस बिल के लिए कस्टम रेट (Ladi / Box)'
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

                          {/* WHOLE-CART SCHEME SECTION: Supports Both Free Ladi AND Free ₹10 Namkeen Pouch (1 Ladi = 10 Pouch, deducts exact buy value from profit!) */}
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
                                  <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                                    <span>
                                      {lang === 'hi'
                                        ? 'स्कीम: फ्री लड़ी / ₹10 नमकीन पाउच'
                                        : 'Scheme: Free Ladi / ₹10 Pouch'}
                                    </span>
                                    {cartSchemeFreeQty > 0 && (
                                      <span className="px-1.5 py-0.2 rounded bg-orange-600 text-white text-[10px] font-black">
                                        +{cartSchemeFreeQty} {lang === 'hi' ? 'लड़ी फ्री' : 'Ladi Free'}
                                      </span>
                                    )}
                                    {cartSchemeFreePouchQty > 0 && (
                                      <span className="px-1.5 py-0.2 rounded bg-amber-600 text-white text-[10px] font-black">
                                        +{cartSchemeFreePouchQty} {lang === 'hi' ? 'पाउच फ्री' : 'Pouch Free'}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10px] text-orange-800 dark:text-orange-300 font-semibold truncate">
                                    {cartSchemeFreeQty > 0 || cartSchemeFreePouchQty > 0
                                      ? lang === 'hi'
                                        ? `फ्री आइटम की खरीद कीमत (Buy Cost) प्रॉफिट से अपने-आप घटेगी`
                                        : `Buy cost of free Ladi & Pouches is automatically deducted from Profit`
                                      : lang === 'hi'
                                      ? `फ्री लड़ी या ₹10 नमकीन के फ्री पाउच (1 लड़ी = 10 पाउच) जोड़ें`
                                      : `Add Free Ladi or ₹10 Namkeen Free Pouches (1 Ladi = 10 Pouches)`}
                                  </p>
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => setIsCartSchemeOpen(!isCartSchemeOpen)}
                                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700 text-[10px] font-extrabold text-orange-700 dark:text-orange-300 shrink-0 whitespace-nowrap"
                              >
                                {isCartSchemeOpen
                                  ? lang === 'hi'
                                    ? 'बंद करें'
                                    : 'Hide'
                                  : cartSchemeFreeQty > 0 || cartSchemeFreePouchQty > 0
                                  ? lang === 'hi'
                                    ? 'बदलें'
                                    : 'Edit'
                                  : lang === 'hi'
                                  ? '+ स्कीम लगाएं'
                                  : '+ Add Scheme'}
                              </button>
                            </div>

                            {isCartSchemeOpen && (
                              <div className="pt-2 border-t border-orange-200/80 dark:border-orange-800/60 space-y-2.5">
                                {/* Option 1: Free Ladi (लड़ी) */}
                                <div className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-orange-200 dark:border-orange-800/70 p-2 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <div>
                                      <span className="text-[11px] font-black text-slate-800 dark:text-slate-100 block">
                                        {lang === 'hi'
                                          ? '1. फ्री लड़ी (Free Ladi):'
                                          : '1. Free Ladi Qty:'}
                                      </span>
                                      <span className="text-[9px] font-bold text-slate-500">
                                        {lang === 'hi'
                                          ? '1 पूरी लड़ी फ्री देने पर उसकी Buy Price प्रॉफिट से घटेगी'
                                          : 'Deducts 1 full Ladi buy cost per free Ladi'}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1 bg-orange-50 dark:bg-slate-800 border border-orange-300 dark:border-orange-700 rounded-lg p-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCartSchemeFreeQty(Math.max(0, cartSchemeFreeQty - 1))
                                        }
                                        className="w-6 h-6 rounded bg-orange-200/80 dark:bg-orange-950 text-orange-900 dark:text-orange-300 font-black text-xs flex items-center justify-center"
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
                                        className="w-11 text-center font-black text-xs bg-transparent text-orange-900 dark:text-orange-200 focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setCartSchemeFreeQty(cartSchemeFreeQty + 1)}
                                        className="w-6 h-6 rounded bg-orange-600 text-white font-black text-xs flex items-center justify-center"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </div>

                                  {/* Quick 1-Tap Free Ladi Buttons */}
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
                                      className="px-2 py-1 rounded-lg bg-orange-50 dark:bg-slate-800 border border-orange-300 dark:border-orange-700 text-[10px] font-extrabold text-orange-800 dark:text-orange-300 hover:bg-orange-100 transition"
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
                                      className="px-2 py-1 rounded-lg bg-orange-50 dark:bg-slate-800 border border-orange-300 dark:border-orange-700 text-[10px] font-extrabold text-orange-800 dark:text-orange-300 hover:bg-orange-100 transition"
                                    >
                                      +1 Ladi
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setCartSchemeFreeQty(2)}
                                      className="px-2 py-1 rounded-lg bg-orange-50 dark:bg-slate-800 border border-orange-300 dark:border-orange-700 text-[10px] font-extrabold text-orange-800 dark:text-orange-300 hover:bg-orange-100 transition"
                                    >
                                      +2 Ladi
                                    </button>
                                    {cartSchemeFreeQty > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => setCartSchemeFreeQty(0)}
                                        className="px-1.5 py-0.5 text-[10px] font-bold text-rose-600 hover:underline ml-auto"
                                      >
                                        {lang === 'hi' ? 'हटाएं' : 'Clear'}
                                      </button>
                                    )}
                                  </div>

                                  {cartSchemeFreeQty > 0 && (
                                    <div className="pt-1 border-t border-orange-100 dark:border-slate-800 space-y-1.5">
                                      <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block">
                                        {lang === 'hi'
                                          ? 'फ्री लड़ी का आइटम (स्टॉक व Buy Cost के लिए):'
                                          : 'Free Ladi Product (for Stock & Buy Cost):'}
                                      </label>
                                      <select
                                        value={cartSchemeFreeProductId}
                                        onChange={(e) => setCartSchemeFreeProductId(e.target.value)}
                                        className="w-full bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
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

                                      {/* Live Buy Cost Profit Deduction Calculation for Free Ladi (Matches Free Pouch calculation!) */}
                                      {(() => {
                                        const targetId =
                                          cartSchemeFreeProductId || cart[0]?.productId;
                                        const targetProd = products.find((p) => p.id === targetId);
                                        const ladiBuy = resolveProductBuyPricePerLadi(
                                          targetProd,
                                          cart.find((c) => c.productId === targetId)?.packSize
                                        );
                                        const totalLadiBuyCost = cartSchemeFreeQty * ladiBuy;
                                        return (
                                          <div className="px-2 py-1 rounded-lg bg-orange-100/80 dark:bg-orange-950/60 text-[10px] font-extrabold text-orange-900 dark:text-orange-200 flex items-center justify-between gap-2">
                                            <span>
                                              {lang === 'hi'
                                                ? `1 लड़ी खरीद ₹${formatPerLadiAmount(ladiBuy)} × ${cartSchemeFreeQty} फ्री लड़ी`
                                                : `1 Ladi Buy ₹${formatPerLadiAmount(ladiBuy)} × ${cartSchemeFreeQty} Free Ladi`}
                                            </span>
                                            <span className="text-rose-600 dark:text-rose-400 font-black whitespace-nowrap">
                                              -₹{formatPerLadiAmount(totalLadiBuyCost)}{' '}
                                              {lang === 'hi' ? 'प्रॉफिट से घटेगा' : 'from Profit'}
                                            </span>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  )}
                                </div>

                                {/* Option 2: Free Pouch (₹10 Namkeen: 1 Ladi = 10 Pouches) */}
                                <div className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-amber-300 dark:border-amber-700/80 p-2 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <div>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="text-[11px] font-black text-slate-800 dark:text-slate-100">
                                          {lang === 'hi'
                                            ? '2. फ्री पाउच (₹10 नमकीन पाउच):'
                                            : '2. Free Pouch (₹10 Namkeen):'}
                                        </span>
                                        <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[9px] font-black">
                                          1 {lang === 'hi' ? 'लड़ी' : 'Ladi'} = {POUCHES_PER_LADI}{' '}
                                          {lang === 'hi' ? 'पाउच' : 'Pouches'}
                                        </span>
                                      </div>
                                      <span className="text-[9px] font-bold text-slate-500 block">
                                        {lang === 'hi'
                                          ? 'जितने पाउच फ्री देंगे, उतने पाउच की Buy Value (लड़ी खरीद ÷ 10) प्रॉफिट से घटेगी'
                                          : 'Deducts exact per-pouch buy cost (Ladi Buy Price ÷ 10) from profit'}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-1 bg-amber-50 dark:bg-slate-800 border border-amber-300 dark:border-amber-700 rounded-lg p-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCartSchemeFreePouchQty(
                                            Math.max(0, cartSchemeFreePouchQty - 1)
                                          )
                                        }
                                        className="w-6 h-6 rounded bg-amber-200/80 dark:bg-amber-950 text-amber-900 dark:text-amber-300 font-black text-xs flex items-center justify-center"
                                      >
                                        -
                                      </button>
                                      <input
                                        type="number"
                                        min="0"
                                        value={
                                          cartSchemeFreePouchQty === 0 ? '' : cartSchemeFreePouchQty
                                        }
                                        placeholder="0"
                                        onChange={(e) =>
                                          setCartSchemeFreePouchQty(
                                            Math.max(0, parseInt(e.target.value) || 0)
                                          )
                                        }
                                        className="w-11 text-center font-black text-xs bg-transparent text-amber-900 dark:text-amber-200 focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCartSchemeFreePouchQty(cartSchemeFreePouchQty + 1)
                                        }
                                        className="w-6 h-6 rounded bg-amber-600 text-white font-black text-xs flex items-center justify-center"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </div>

                                  {/* Quick 1-Tap Free Pouch Buttons */}
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {[1, 2, 3, 5, 10].map((pCount) => (
                                      <button
                                        key={pCount}
                                        type="button"
                                        onClick={() => setCartSchemeFreePouchQty(pCount)}
                                        className={`px-2 py-1 rounded-lg border text-[10px] font-extrabold transition ${
                                          cartSchemeFreePouchQty === pCount
                                            ? 'bg-amber-600 text-white border-amber-600'
                                            : 'bg-amber-50 dark:bg-slate-800 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300 hover:bg-amber-100'
                                        }`}
                                      >
                                        +{pCount} {lang === 'hi' ? 'पाउच' : 'Pouch'}
                                        {pCount === 10
                                          ? lang === 'hi'
                                            ? ' (1 लड़ी)'
                                            : ' (1 Ladi)'
                                          : ''}
                                      </button>
                                    ))}
                                    {cartSchemeFreePouchQty > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => setCartSchemeFreePouchQty(0)}
                                        className="px-1.5 py-0.5 text-[10px] font-bold text-rose-600 hover:underline ml-auto"
                                      >
                                        {lang === 'hi' ? 'हटाएं' : 'Clear'}
                                      </button>
                                    )}
                                  </div>

                                  {cartSchemeFreePouchQty > 0 && (
                                    <div className="pt-1 border-t border-amber-100 dark:border-slate-800 space-y-1.5">
                                      <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block">
                                        {lang === 'hi'
                                          ? 'कौन-सा ₹10 नमकीन पाउच फ्री दिया है?'
                                          : 'Which ₹10 Namkeen product pouch is given free?'}
                                      </label>
                                      <select
                                        value={
                                          cartSchemeFreePouchProductId || cartSchemeFreeProductId
                                        }
                                        onChange={(e) =>
                                          setCartSchemeFreePouchProductId(e.target.value)
                                        }
                                        className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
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

                                      {(() => {
                                        const targetId =
                                          cartSchemeFreePouchProductId ||
                                          cartSchemeFreeProductId ||
                                          cart[0]?.productId;
                                        const targetProd = products.find((p) => p.id === targetId);
                                        const ladiBuy = resolveProductBuyPricePerLadi(
                                          targetProd,
                                          cart.find((c) => c.productId === targetId)?.packSize
                                        );
                                        const perPouchBuy = ladiBuy / POUCHES_PER_LADI;
                                        const totalPouchBuyCost =
                                          cartSchemeFreePouchQty * perPouchBuy;
                                        return (
                                          <div className="px-2 py-1 rounded-lg bg-amber-100/70 dark:bg-amber-950/60 text-[10px] font-extrabold text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                                            <span>
                                              {lang === 'hi'
                                                ? `1 लड़ी खरीद ₹${formatPerLadiAmount(ladiBuy)} ÷ 10 = ₹${formatPerLadiAmount(perPouchBuy)}/पाउच`
                                                : `1 Ladi Buy ₹${formatPerLadiAmount(ladiBuy)} ÷ 10 = ₹${formatPerLadiAmount(perPouchBuy)}/Pouch`}
                                            </span>
                                            <span className="text-rose-600 dark:text-rose-400 font-black whitespace-nowrap">
                                              -₹{formatPerLadiAmount(totalPouchBuyCost)}{' '}
                                              {lang === 'hi' ? 'प्रॉफिट से घटेगा' : 'from Profit'}
                                            </span>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Customer Details + Editable Invoice No + Compact Bill Date + Note Icon + Customer Info */}
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-2 bg-slate-50/40 dark:bg-slate-800/30">
                            {/* Invoice Number Row inside Customer Details (Clean, clickable to edit with auto-increment preview) */}
                            <div className="pb-1.5 border-b border-slate-200/70 dark:border-slate-800 space-y-1.5">
                              {isEditingInvoiceNo ? (
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0">
                                      {lang === 'hi' ? 'बिल नं.:' : 'Invoice No:'}
                                    </span>
                                    <input
                                      type="text"
                                      value={invoiceNoDraft}
                                      onChange={(e) => setInvoiceNoDraft(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveInvoiceNo();
                                        if (e.key === 'Escape') setIsEditingInvoiceNo(false);
                                      }}
                                      autoFocus
                                      placeholder="INV-2026-D56"
                                      className="flex-1 min-w-0 bg-white dark:bg-slate-900 border border-emerald-400 dark:border-emerald-600 rounded-lg px-2 py-1 text-xs font-black text-slate-900 dark:text-white focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={handleSaveInvoiceNo}
                                      className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-black flex items-center gap-1 shrink-0"
                                    >
                                      <Check className="w-3 h-3" />
                                      <span>{lang === 'hi' ? 'सेव' : 'Save'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setIsEditingInvoiceNo(false)}
                                      className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black shrink-0"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                  {invoiceNoDraft.trim() && (
                                    <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 pl-5">
                                      ➔ {lang === 'hi' ? 'अगला ऑटो नंबर:' : 'Next auto number:'}{' '}
                                      {getNextInvoiceNumber(invoiceNoDraft)}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                      {lang === 'hi' ? 'इनवॉइस नंबर:' : 'Invoice No:'}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={handleOpenEditInvoiceNo}
                                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-black flex items-center gap-1.5 transition active:scale-95 ${
                                      isOldPadBill
                                        ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                                        : 'bg-white dark:bg-slate-900 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50'
                                    }`}
                                    title={
                                      lang === 'hi'
                                        ? 'इनवॉइस नंबर एडिट करने के लिए टैप करें'
                                        : 'Tap to edit Invoice Number'
                                    }
                                  >
                                    <span>{currentBillNumber}</span>
                                    <Edit3 className="w-3 h-3 opacity-75" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Compact Bill Date Row (Takes minimal space, right below Invoice No) */}
                            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/70 dark:border-slate-800">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                                  {lang === 'hi' ? 'बिल की तारीख:' : 'Bill Date:'}
                                </span>
                                {isNotTodayDateInput(padBillDate) && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[9px] font-black whitespace-nowrap">
                                    {formatShortDisplayDate(padBillDate)}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {isNotTodayDateInput(padBillDate) && (
                                  <button
                                    type="button"
                                    onClick={() => setPadBillDate(getTodayDateInput())}
                                    className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 text-[10px] font-black hover:bg-emerald-200 transition whitespace-nowrap"
                                  >
                                    {lang === 'hi' ? 'आज (Today)' : 'Today'}
                                  </button>
                                )}
                                <input
                                  type="date"
                                  value={padBillDate}
                                  max={getTodayDateInput()}
                                  onChange={(e) =>
                                    setPadBillDate(e.target.value || getTodayDateInput())
                                  }
                                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-white focus:outline-none focus:border-emerald-500"
                                />
                                {/* Compact Bill Note Icon Button */}
                                <button
                                  type="button"
                                  onClick={() => setIsCartNoteOpen((prev) => !prev)}
                                  className={`relative p-1.5 rounded-lg border transition flex items-center justify-center shrink-0 active:scale-95 ${
                                    isCartNoteOpen || padNotes.trim()
                                      ? 'bg-amber-50 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-amber-300 hover:text-amber-600'
                                  }`}
                                  title={
                                    lang === 'hi'
                                      ? 'बिल पर नोट जोड़ें (Note)'
                                      : 'Add Bill Note / Remark'
                                  }
                                  aria-label="Add bill note"
                                >
                                  <StickyNote className="w-3.5 h-3.5" />
                                  {padNotes.trim() && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 absolute -top-0.5 -right-0.5" />
                                  )}
                                </button>
                              </div>
                            </div>
                            <div className="space-y-2">
                              {/* Full-Width (Wide) Customer Name Box with Customer Icon & Dropdown showing Address under Name */}
                              <CustomerNameAutocomplete
                                value={customerName}
                                onChange={(val) => setCustomerName(val)}
                                onSelectCustomer={(cust) => {
                                  setCustomerName(cust.name);
                                  if (cust.phone) {
                                    setCustomerPhone(cust.phone);
                                  }
                                  if (cust.address) {
                                    setCustomerAddress(cust.address);
                                  }
                                }}
                                placeholder={
                                  isOldPadBill
                                    ? lang === 'hi'
                                      ? 'ग्राहक का नाम (ज़रूरी) *'
                                      : 'Customer Name (Required) *'
                                    : lang === 'hi'
                                    ? 'ग्राहक का नाम लिखें या खोजें (Customer Name)'
                                    : 'Search or Enter Customer Name'
                                }
                                lang={lang}
                                bills={bills}
                                iconClassName="w-4 h-4 text-emerald-600 dark:text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                                inputClassName="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-6 py-2 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                              />

                              {/* Contact Number Box (with Contact/Phone Icon) & Customer Address Box (with Location Icon) */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="relative">
                                  <Phone className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <input
                                    type="tel"
                                    placeholder={
                                      lang === 'hi'
                                        ? 'मोबाइल / कॉन्टैक्ट नंबर'
                                        : 'Contact / Phone Number'
                                    }
                                    value={customerPhone}
                                    onChange={(e) => setCustomerPhone(e.target.value)}
                                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-2.5 py-2 text-xs font-semibold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                                  />
                                </div>

                                <div className="relative">
                                  <MapPin className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <input
                                    type="text"
                                    placeholder={
                                      lang === 'hi'
                                        ? 'ग्राहक का पता (Address)'
                                        : 'Customer Address / Location'
                                    }
                                    value={customerAddress}
                                    onChange={(e) => setCustomerAddress(e.target.value)}
                                    className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-2.5 py-2 text-xs font-semibold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                                  />
                                </div>
                              </div>

                              {/* Collapsible Compact Bill Note Input (toggled via Note icon) */}
                              {(isCartNoteOpen || padNotes.trim() !== '') && (
                                <div className="relative">
                                  <StickyNote className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <input
                                    type="text"
                                    placeholder={
                                      lang === 'hi'
                                        ? 'बिल पर कोई नोट या रिमार्क लिखें (Optional)...'
                                        : 'Add optional bill note / remark...'
                                    }
                                    value={padNotes}
                                    onChange={(e) => setPadNotes(e.target.value)}
                                    className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl pl-9 pr-7 py-2 text-xs font-semibold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                                  />
                                  {padNotes && (
                                    <button
                                      type="button"
                                      onClick={() => setPadNotes('')}
                                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              )}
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
                              onClick={() =>
                                handleOpenMixBoxModal({
                                  fromSelectedIds: selectedBulkProductIds,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-xl bg-violet-100 text-violet-900 hover:bg-white font-black text-xs shadow-xs active:scale-95 transition flex items-center gap-1"
                            >
                              <Package className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'hi' ? 'Mix Box' : 'Pack Box'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsBulkPriceModalOpen(true)}
                              className="px-2.5 py-1.5 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 font-black text-xs shadow-xs active:scale-95 transition flex items-center gap-1"
                            >
                              <Tag className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'hi'
                                  ? 'भाव बदलें'
                                  : 'Bulk Rate'}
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
                              {isOldPadBill && parsedAlreadyPaid > 0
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

            {/* MIX BOX BUILDER MODAL (Pack e.g. 20 Ladi out of 25 Namkeen Ladi into '1 Box Namkeen Mix' with Scheme & Custom Box Rate, leaving 5 Ladi billed separately) */}
            <AnimatePresence>
              {isMixBoxModalOpen && (
                <div
                  onClick={() => setIsMixBoxModalOpen(false)}
                  className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-4"
                >
                  <motion.div
                    onClick={(e) => e.stopPropagation()}
                    initial={{ opacity: 0, scale: 0.95, y: 20 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 20 }}
                    className="w-full max-w-md max-h-[92vh] bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-violet-200 dark:border-violet-800 overflow-hidden flex flex-col"
                  >
                    {/* Modal Header */}
                    <div className="p-3.5 bg-gradient-to-r from-violet-600 to-indigo-700 text-white flex items-center justify-between shrink-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                          <Package className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-black text-sm truncate">
                            {editingMixBoxId
                              ? lang === 'hi'
                                ? 'Mix Box एडिट करें'
                                : 'Edit Mix Box'
                              : lang === 'hi'
                              ? '📦 Mix Box बनाएं (इनवॉइस के लिए)'
                              : '📦 Pack Mix Box for Invoice'}
                          </h3>
                          <p className="text-[10px] text-violet-100 font-semibold truncate">
                            {lang === 'hi'
                              ? 'PDF बिल में 1 Box दिखेगा (ब्रैकेट में आइटम) और बाकी लड़ी अलग बिल होंगी'
                              : 'Consolidates packed ladi into 1 Box on PDF & bills remaining separately'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsMixBoxModalOpen(false)}
                        className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {(() => {
                      const otherBoxes = editingMixBoxId
                        ? mixBoxes.filter((b) => b.id !== editingMixBoxId)
                        : mixBoxes;
                      const otherPackedMap = getPackedLadiByProductMap(otherBoxes);

                      const modalItems = cart
                        .map((item) => {
                          const totalLadi = item.cartonQty * item.packSize + item.pieceQty;
                          const alreadyPacked = otherPackedMap.get(item.productId) || 0;
                          const maxAvailable = Math.max(0, totalLadi - alreadyPacked);
                          const cat = getCartItemCategory(item.productId);
                          const allocated = Math.max(
                            0,
                            Math.min(maxAvailable, mixBoxAllocations[item.productId] || 0)
                          );
                          const effectiveRate =
                            Math.round(getEffectiveCartItemLadiPrice(item) * 100) / 100;
                          return {
                            item,
                            category: cat,
                            totalLadi,
                            maxAvailable,
                            allocated,
                            remainingLoose: Math.max(0, maxAvailable - allocated),
                            effectiveRate,
                          };
                        })
                        .filter((entry) => {
                          if (entry.maxAvailable <= 0) return false;
                          if (mixBoxCategoryFilter !== 'all') {
                            return entry.category === mixBoxCategoryFilter;
                          }
                          return true;
                        });

                      const totalAvailableInFilter = modalItems.reduce(
                        (acc, e) => acc + e.maxAvailable,
                        0
                      );
                      const totalAllocatedLadi = Object.entries(mixBoxAllocations).reduce(
                        (acc, [prodId, qty]) => {
                          const cartIt = cart.find((c) => c.productId === prodId);
                          if (!cartIt) return acc;
                          const tot = cartIt.cartonQty * cartIt.packSize + cartIt.pieceQty;
                          const alr = otherPackedMap.get(prodId) || 0;
                          const maxAv = Math.max(0, tot - alr);
                          return acc + Math.max(0, Math.min(maxAv, qty || 0));
                        },
                        0
                      );
                      const remainingLooseInFilter = Math.max(
                        0,
                        totalAvailableInFilter -
                          modalItems.reduce((acc, e) => acc + e.allocated, 0)
                      );
                      const autoCalculatedSum = computeAllocationsDefaultSum(mixBoxAllocations);
                      const activeComponentsPreview = cart
                        .map((c) => {
                          const tot = c.cartonQty * c.packSize + c.pieceQty;
                          const alr = otherPackedMap.get(c.productId) || 0;
                          const maxAv = Math.max(0, tot - alr);
                          const alloc = Math.max(
                            0,
                            Math.min(maxAv, mixBoxAllocations[c.productId] || 0)
                          );
                          return { name: c.productName, qty: alloc };
                        })
                        .filter((x) => x.qty > 0);

                      return (
                        <>
                          <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
                            {/* Step 1: Category Filter Pills (e.g. Namkeen: 25 Ladi, Snacks: 15 Ladi) */}
                            <div className="space-y-1">
                              <label className="text-[11px] font-black text-slate-700 dark:text-slate-200 block">
                                {lang === 'hi'
                                  ? '1. किस कैटेगरी का Mix Box बनाना है?'
                                  : '1. Choose Category to Pack:'}
                              </label>
                              <div className="flex flex-wrap gap-1.5">
                                {cartCategoryBreakdown.map((catInfo) => {
                                  const catUnpacked = cart.reduce((acc, c) => {
                                    if (getCartItemCategory(c.productId) !== catInfo.category)
                                      return acc;
                                    const tot = c.cartonQty * c.packSize + c.pieceQty;
                                    const alr = otherPackedMap.get(c.productId) || 0;
                                    return acc + Math.max(0, tot - alr);
                                  }, 0);
                                  const isSelectedCat = mixBoxCategoryFilter === catInfo.category;
                                  return (
                                    <button
                                      key={catInfo.category}
                                      type="button"
                                      onClick={() => handleChangeMixBoxCategory(catInfo.category)}
                                      className={`px-2.5 py-1 rounded-xl text-[11px] font-black border transition flex items-center gap-1 ${
                                        isSelectedCat
                                          ? 'bg-violet-600 text-white border-violet-600 shadow-2xs'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-violet-400'
                                      }`}
                                    >
                                      <span>{catInfo.category}</span>
                                      <span
                                        className={`px-1.5 py-0.2 rounded text-[10px] ${
                                          isSelectedCat
                                            ? 'bg-white/20 text-white'
                                            : 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300'
                                        }`}
                                      >
                                        {catUnpacked} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                                      </span>
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() => handleChangeMixBoxCategory('all')}
                                  className={`px-2.5 py-1 rounded-xl text-[11px] font-black border transition ${
                                    mixBoxCategoryFilter === 'all'
                                      ? 'bg-violet-600 text-white border-violet-600 shadow-2xs'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {lang === 'hi' ? 'सभी आइटम (All)' : 'All Cart Items'}
                                </button>
                              </div>
                            </div>

                            {/* Step 2: Quick Target Ladi Size (12L, 20L, 24L, All + Custom Ladi Input) + Box Name */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="text-[11px] font-black text-slate-700 dark:text-slate-200 block mb-1">
                                  {lang === 'hi'
                                    ? '2. बॉक्स का नाम (इनवॉइस पर दिखेगा):'
                                    : '2. Box Name on Invoice:'}
                                </label>
                                <input
                                  type="text"
                                  value={mixBoxNameInput}
                                  onChange={(e) => setMixBoxNameInput(e.target.value)}
                                  placeholder={
                                    lang === 'hi' ? 'जैसे: Namkeen Mix' : 'e.g. Namkeen Mix'
                                  }
                                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-violet-600"
                                />
                              </div>

                              <div>
                                <label className="text-[11px] font-black text-slate-700 dark:text-slate-200 block mb-1">
                                  {lang === 'hi'
                                    ? 'कितनी लड़ी का बॉक्स बनाना है? (कस्टम या बटन):'
                                    : 'Target Ladi in Box (Preset or Custom):'}
                                </label>
                                <div className="flex items-center gap-1 flex-wrap">
                                  {[12, 20, 24, 30].map((presetSize) => (
                                    <button
                                      key={presetSize}
                                      type="button"
                                      onClick={() => handleApplyMixBoxTargetCount(presetSize)}
                                      className={`px-2 py-1 rounded-lg text-[10px] font-black border transition ${
                                        totalAllocatedLadi === presetSize
                                          ? 'bg-violet-600 text-white border-violet-600'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-violet-400'
                                      }`}
                                    >
                                      {presetSize}L
                                    </button>
                                  ))}
                                  {totalAvailableInFilter > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleApplyMixBoxTargetCount(totalAvailableInFilter)
                                      }
                                      className={`px-2 py-1 rounded-lg text-[10px] font-black border transition ${
                                        totalAllocatedLadi === totalAvailableInFilter
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                      }`}
                                    >
                                      {lang === 'hi'
                                        ? `सब (${totalAvailableInFilter}L)`
                                        : `All (${totalAvailableInFilter}L)`}
                                    </button>
                                  )}

                                  {/* Custom Target Ladi Input so user can build a box of ANY custom Ladi count */}
                                  <div className="flex items-center gap-1 bg-violet-50 dark:bg-slate-800 border border-violet-300 dark:border-violet-700 rounded-lg px-1.5 py-0.5">
                                    <span className="text-[9px] font-extrabold text-violet-700 dark:text-violet-300 whitespace-nowrap">
                                      {lang === 'hi' ? 'कस्टम:' : 'Custom:'}
                                    </span>
                                    <input
                                      type="number"
                                      min="1"
                                      max={Math.max(1, totalAvailableInFilter)}
                                      value={mixBoxTargetSizeInput}
                                      placeholder={lang === 'hi' ? 'लड़ी' : 'Ladi'}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        setMixBoxTargetSizeInput(raw);
                                        const parsed = parseInt(raw);
                                        if (!isNaN(parsed) && parsed > 0) {
                                          const nextAlloc = computeAutoAllocationsForCategory(
                                            mixBoxCategoryFilter,
                                            parsed,
                                            editingMixBoxId
                                          );
                                          setMixBoxAllocations(nextAlloc);
                                          if (!isMixBoxRateManuallyEdited) {
                                            setMixBoxCustomRateInput(
                                              String(computeAllocationsDefaultSum(nextAlloc))
                                            );
                                          }
                                        }
                                      }}
                                      className="w-11 text-center font-black text-xs bg-white dark:bg-slate-900 border border-violet-200 dark:border-violet-700 rounded px-1 py-0.5 text-violet-900 dark:text-violet-100 focus:outline-none"
                                    />
                                    <span className="text-[9px] font-black text-violet-600 dark:text-violet-400">
                                      L
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Step 3: Per-Item Ladi Allocation inside Box vs Loose Billed */}
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-black text-slate-700 dark:text-slate-200">
                                  {lang === 'hi'
                                    ? '3. बॉक्स में कौन-सी कितनी लड़ी रखनी है:'
                                    : '3. Ladi inside Box vs Loose Billed:'}
                                </span>
                                <span className="font-black text-violet-700 dark:text-violet-300">
                                  {lang === 'hi'
                                    ? `बॉक्स में: ${totalAllocatedLadi} लड़ी • अलग बिल: ${remainingLooseInFilter} लड़ी`
                                    : `In Box: ${totalAllocatedLadi}L • Separate: ${remainingLooseInFilter}L`}
                                </span>
                              </div>

                              <div className="max-h-44 overflow-y-auto space-y-1.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                                {modalItems.length === 0 ? (
                                  <p className="text-center py-4 text-xs font-bold text-slate-400">
                                    {lang === 'hi'
                                      ? 'इस कैटेगरी की सभी लड़ी पहले से बॉक्स में पैक हैं।'
                                      : 'All ladi in this category are already packed.'}
                                  </p>
                                ) : (
                                  modalItems.map((entry) => (
                                    <div
                                      key={entry.item.productId}
                                      className={`p-2 rounded-xl border flex items-center justify-between gap-2 text-xs transition ${
                                        entry.allocated > 0
                                          ? 'bg-white dark:bg-slate-900 border-violet-300 dark:border-violet-700'
                                          : 'bg-slate-100/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-75'
                                      }`}
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="font-extrabold text-slate-900 dark:text-white truncate">
                                          {entry.item.productName}
                                        </div>
                                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                                          <span>
                                            {lang === 'hi' ? 'उपलब्ध:' : 'Cart:'}{' '}
                                            <strong>{entry.maxAvailable}L</strong> (₹
                                            {entry.effectiveRate}/L)
                                          </span>
                                          {entry.remainingLoose > 0 && (
                                            <span className="text-amber-700 dark:text-amber-400 font-bold">
                                              • {lang === 'hi' ? 'अलग बिल:' : 'Loose:'}{' '}
                                              {entry.remainingLoose}L
                                            </span>
                                          )}
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleUpdateMixBoxItemLadi(
                                              entry.item.productId,
                                              entry.allocated - 1,
                                              entry.maxAvailable
                                            )
                                          }
                                          className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-black text-xs flex items-center justify-center"
                                        >
                                          -
                                        </button>
                                        <input
                                          type="number"
                                          min="0"
                                          max={entry.maxAvailable}
                                          value={entry.allocated === 0 ? '' : entry.allocated}
                                          placeholder="0"
                                          onChange={(e) =>
                                            handleUpdateMixBoxItemLadi(
                                              entry.item.productId,
                                              parseInt(e.target.value) || 0,
                                              entry.maxAvailable
                                            )
                                          }
                                          className="w-11 bg-violet-50 dark:bg-slate-800 border border-violet-300 dark:border-violet-700 rounded-lg py-0.5 text-center font-black text-xs text-violet-900 dark:text-violet-200"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleUpdateMixBoxItemLadi(
                                              entry.item.productId,
                                              entry.allocated + 1,
                                              entry.maxAvailable
                                            )
                                          }
                                          className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-black text-xs flex items-center justify-center"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>
                            </div>

                            {/* Step 4: Box Scheme Free Ladi & Free Pouch (e.g., 20 Ladi Mix Box par +1 Ladi Free or +5 Pouch Free) */}
                            <div className="rounded-xl border border-orange-200 dark:border-orange-800/70 bg-orange-50/60 dark:bg-orange-950/25 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-black text-orange-900 dark:text-orange-200 flex items-center gap-1">
                                  <Gift className="w-3.5 h-3.5 text-orange-600" />
                                  <span>
                                    {lang === 'hi'
                                      ? '4. इस बॉक्स पर फ्री लड़ी / फ्री पाउच:'
                                      : '4. Scheme Free Ladi / Pouch on Box:'}
                                  </span>
                                </span>
                                <div className="flex items-center gap-1">
                                  {[0, 1, 2].map((fCount) => (
                                    <button
                                      key={fCount}
                                      type="button"
                                      onClick={() => setMixBoxFreeQtyInput(fCount)}
                                      className={`px-2 py-0.5 rounded-lg text-[10px] font-black border transition ${
                                        mixBoxFreeQtyInput === fCount
                                          ? 'bg-orange-600 text-white border-orange-600'
                                          : 'bg-white dark:bg-slate-900 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-700'
                                      }`}
                                    >
                                      {fCount === 0
                                        ? lang === 'hi'
                                          ? '0 लड़ी'
                                          : '0 Ladi'
                                        : `+${fCount} Ladi`}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Free Pouch selector inside Mix Box Modal (1 Ladi = 10 Pouches) */}
                              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-orange-200/60 dark:border-orange-800/50">
                                <span className="text-[10px] font-extrabold text-amber-900 dark:text-amber-300">
                                  {lang === 'hi'
                                    ? 'फ्री ₹10 नमकीन पाउच (1 लड़ी = 10 पाउच):'
                                    : 'Free ₹10 Pouches (1 Ladi = 10 Pouches):'}
                                </span>
                                <div className="flex items-center gap-1">
                                  {[0, 1, 2, 5].map((pCount) => (
                                    <button
                                      key={pCount}
                                      type="button"
                                      onClick={() => setMixBoxFreePouchQtyInput(pCount)}
                                      className={`px-2 py-0.5 rounded-lg text-[10px] font-black border transition ${
                                        mixBoxFreePouchQtyInput === pCount
                                          ? 'bg-amber-600 text-white border-amber-600'
                                          : 'bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                      }`}
                                    >
                                      {pCount === 0
                                        ? lang === 'hi'
                                          ? '0 पाउच'
                                          : '0 Pouch'
                                        : `+${pCount} Pouch`}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {(mixBoxFreeQtyInput > 0 || mixBoxFreePouchQtyInput > 0) && (
                                <div className="pt-1.5 border-t border-orange-200/60 dark:border-orange-800/50 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                                      {lang === 'hi'
                                        ? 'फ्री आइटम किस प्रोडक्ट से:'
                                        : 'Free item product:'}
                                    </span>
                                    <select
                                      value={mixBoxFreeProductIdInput}
                                      onChange={(e) => setMixBoxFreeProductIdInput(e.target.value)}
                                      className="bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-900 dark:text-white max-w-[180px]"
                                    >
                                      {cart.map((c) => (
                                        <option key={c.productId} value={c.productId}>
                                          {c.productName}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  {(() => {
                                    const targetId =
                                      mixBoxFreeProductIdInput || cart[0]?.productId;
                                    const targetProd = products.find((p) => p.id === targetId);
                                    const ladiBuy = resolveProductBuyPricePerLadi(
                                      targetProd,
                                      cart.find((c) => c.productId === targetId)?.packSize
                                    );
                                    const perPouchBuy = ladiBuy / POUCHES_PER_LADI;
                                    const freeLadiCost = mixBoxFreeQtyInput * ladiBuy;
                                    const freePouchCost = mixBoxFreePouchQtyInput * perPouchBuy;
                                    const totalBoxFreeCost = freeLadiCost + freePouchCost;
                                    return (
                                      <div className="px-2 py-1 rounded-lg bg-orange-100/80 dark:bg-orange-950/60 text-[10px] font-extrabold text-orange-900 dark:text-orange-200 flex items-center justify-between gap-2">
                                        <span>
                                          {mixBoxFreeQtyInput > 0 &&
                                            `${mixBoxFreeQtyInput}L × ₹${formatPerLadiAmount(ladiBuy)}`}
                                          {mixBoxFreeQtyInput > 0 &&
                                            mixBoxFreePouchQtyInput > 0 &&
                                            ' + '}
                                          {mixBoxFreePouchQtyInput > 0 &&
                                            `${mixBoxFreePouchQtyInput}P × ₹${formatPerLadiAmount(perPouchBuy)}`}
                                        </span>
                                        <span className="text-rose-600 dark:text-rose-400 font-black whitespace-nowrap">
                                          -₹{formatPerLadiAmount(totalBoxFreeCost)}{' '}
                                          {lang === 'hi' ? 'प्रॉफिट से घटेगा' : 'from Profit'}
                                        </span>
                                      </div>
                                    );
                                  })()}
                                </div>
                              )}
                            </div>

                            {/* Step 5: Custom Box Rate (₹) */}
                            <div className="rounded-xl border-2 border-violet-300 dark:border-violet-700 bg-violet-50/50 dark:bg-violet-950/30 p-2.5 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <label className="text-xs font-black text-slate-900 dark:text-white block">
                                    {lang === 'hi'
                                      ? '5. इस Mix Box का कस्टम रेट (₹):'
                                      : '5. Custom Box Rate (₹):'}
                                  </label>
                                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                    {lang === 'hi'
                                      ? `लड़ी के हिसाब से जोड़: ₹${autoCalculatedSum}`
                                      : `Calculated from Ladi rates: ₹${autoCalculatedSum}`}
                                    {isMixBoxRateManuallyEdited && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setMixBoxCustomRateInput(String(autoCalculatedSum));
                                          setIsMixBoxRateManuallyEdited(false);
                                        }}
                                        className="ml-1.5 text-violet-600 dark:text-violet-400 font-black underline"
                                      >
                                        {lang === 'hi' ? 'डिफ़ॉल्ट ₹' + autoCalculatedSum : 'Reset'}
                                      </button>
                                    )}
                                  </span>
                                </div>

                                <div className="relative w-28">
                                  <span className="absolute left-2.5 top-1.5 text-sm font-black text-violet-600">
                                    ₹
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    value={mixBoxCustomRateInput}
                                    onChange={(e) => {
                                      setMixBoxCustomRateInput(e.target.value);
                                      setIsMixBoxRateManuallyEdited(true);
                                    }}
                                    className="w-full pl-6 pr-2.5 py-1.5 bg-white dark:bg-slate-900 border-2 border-violet-400 dark:border-violet-600 rounded-xl text-sm font-black text-right text-slate-900 dark:text-white focus:outline-none"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Live PDF Invoice Line Preview */}
                            {activeComponentsPreview.length > 0 && (
                              <div className="rounded-xl bg-slate-900 text-white p-2.5 space-y-1">
                                <div className="flex items-center justify-between text-[10px] text-emerald-300 font-black uppercase tracking-wider">
                                  <span>
                                    {lang === 'hi'
                                      ? '📄 PDF इनवॉइस पर ऐसे दिखेगा:'
                                      : '📄 PDF Invoice Preview:'}
                                  </span>
                                  <span>
                                    ₹
                                    {(
                                      parseFloat(mixBoxCustomRateInput) || autoCalculatedSum
                                    ).toLocaleString('en-IN')}
                                  </span>
                                </div>
                                <p className="text-[11px] font-bold text-slate-100 leading-snug">
                                  1 Box {mixBoxNameInput.trim() || 'Mix Box'} (
                                  {activeComponentsPreview
                                    .map((c) => `${c.name} ${c.qty}`)
                                    .join(', ')}
                                  )
                                  {mixBoxFreeQtyInput > 0
                                    ? ` [+${mixBoxFreeQtyInput} Ladi Free]`
                                    : ''}
                                  {mixBoxFreePouchQtyInput > 0
                                    ? ` [+${mixBoxFreePouchQtyInput} Pouch Free]`
                                    : ''}
                                </p>
                                {remainingLooseInFilter > 0 && (
                                  <p className="text-[10px] text-amber-300 font-semibold">
                                    {lang === 'hi'
                                      ? `+ बाकी बची ${remainingLooseInFilter} लड़ी इनवॉइस में अलग से बिल होंगी।`
                                      : `+ Remaining ${remainingLooseInFilter} loose Ladi will be billed on separate rows.`}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Modal Footer */}
                          <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setIsMixBoxModalOpen(false)}
                              className="px-3.5 py-2.5 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs"
                            >
                              {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveMixBoxFromModal}
                              className="flex-1 py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-black text-xs shadow-md active:scale-95 transition flex items-center justify-center gap-1.5"
                            >
                              <Check className="w-4 h-4" />
                              <span>
                                {lang === 'hi'
                                  ? `1 Box ${
                                      mixBoxNameInput.trim() || 'Mix'
                                    } (${totalAllocatedLadi} लड़ी) पैक करें`
                                  : `Save 1 Box (${totalAllocatedLadi} Ladi)`}
                              </span>
                            </button>
                          </div>
                        </>
                      );
                    })()}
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
        onUpdateLadiQty={(prodId, boxQty, ladiQty) => {
          if (boxQty <= 0 && ladiQty <= 0) {
            handleRemoveFromCart(prodId);
          } else {
            handleUpdateItemQty(prodId, boxQty, ladiQty);
          }
        }}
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
