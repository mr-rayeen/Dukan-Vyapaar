import React, { useState, useMemo, useRef } from 'react';
import { Product, StockMovement } from '../../types';
import { decomposePieces, isLowStock } from '../../utils/stockLogic';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import {
  compressMultipleProductImages,
  getProductImages,
} from '../../utils/imageUtils';
import { ProductImageViewerModal } from '../common/ProductImageViewerModal';
import { showToast } from '../common/ToastProvider';
import { useBackHandler } from '../../utils/hapticAndBack';
import { StockAuditModal, StockAuditAdjustmentItem } from './StockAuditModal';
import {
  MergeProductsModal,
  MergeGroupPayload,
  findAutoDuplicateGroups,
} from './MergeProductsModal';
import {
  Search,
  Plus,
  AlertTriangle,
  ChevronRight,
  Boxes,
  Trash2,
  CheckSquare,
  Square,
  FolderPlus,
  Tag,
  X,
  ArrowUpDown,
  ArrowUpNarrowWide,
  ArrowDownAZ,
  ClipboardCheck,
  Camera,
  ZoomIn,
  GitMerge,
  LayoutGrid,
  List,
  Package,
} from 'lucide-react';

type InventorySortOption = 'default' | 'stock_asc' | 'name_asc';
type InventoryViewMode = 'list' | 'grid';

interface InventoryScreenProps {
  products: Product[];
  movements?: StockMovement[];
  onOpenAddProduct: () => void;
  onSelectProduct: (product: Product) => void;
  onOpenAddStock?: (product: Product) => void;
  onDeleteProduct?: (productId: string) => void;
  onBulkDeleteProducts?: (productIds: string[]) => void;
  onBulkUpdateCategory?: (productIds: string[], newCategory: string) => void;
  onCommitStockAudit?: (adjustments: StockAuditAdjustmentItem[], auditNote?: string) => void;
  onMergeProductGroups?: (groups: MergeGroupPayload[]) => void;
  onUpdateProductImage?: (
    product: Product,
    newImageOrImages: string | string[] | undefined
  ) => void;
  lang: 'hi' | 'en';
}

const PRESET_CATEGORIES = [
  'Namkeen',
  'Biscuit',
  'Snacks & Chips',
  'Kurkure & Fryums',
  'Confectionery',
  'Beverages',
  'Spices & Masala',
  'General',
];

export const InventoryScreen: React.FC<InventoryScreenProps> = ({
  products,
  movements = [],
  onOpenAddProduct,
  onSelectProduct,
  onOpenAddStock,
  onDeleteProduct,
  onBulkDeleteProducts,
  onBulkUpdateCategory,
  onCommitStockAudit,
  onMergeProductGroups,
  onUpdateProductImage,
  lang,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [filterLowStockOnly, setFilterLowStockOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<InventorySortOption>('default');
  const [viewMode, setViewMode] = useState<InventoryViewMode>(() => {
    try {
      const saved = localStorage.getItem('bhatia_inventory_view_mode');
      return saved === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState<boolean>(false);
  const [auditScopedIds, setAuditScopedIds] = useState<string[] | undefined>(undefined);

  const handleToggleViewMode = (mode: InventoryViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('bhatia_inventory_view_mode', mode);
    } catch {
      // ignore storage error
    }
  };

  // Product Image Showcase Viewer & Direct Upload State
  const [viewerProduct, setViewerProduct] = useState<Product | null>(null);
  const [photoUploadTargetProduct, setPhotoUploadTargetProduct] = useState<Product | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const handleQuickPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !photoUploadTargetProduct || !onUpdateProductImage) return;
    try {
      const existing = getProductImages(photoUploadTargetProduct);
      const compressedList = await compressMultipleProductImages(files);
      if (compressedList.length > 0) {
        onUpdateProductImage(photoUploadTargetProduct, [...existing, ...compressedList]);
      }
    } catch {
      // ignore error
    } finally {
      setPhotoUploadTargetProduct(null);
      if (quickPhotoInputRef.current) {
        quickPhotoInputRef.current.value = '';
      }
    }
  };

  // Multi-select state (triggered by holding/long-pressing an item or tapping Select button)
  const [isSelectionMode, setIsSelectionMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState<boolean>(false);
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState<boolean>(false);
  const [customCategoryInput, setCustomCategoryInput] = useState<string>('');

  // Merge Products Modal State (Auto-duplicates & Manual Selected Stocks)
  const [isMergeModalOpen, setIsMergeModalOpen] = useState<boolean>(false);
  const [mergeModalMode, setMergeModalMode] = useState<'manual' | 'auto_duplicates'>(
    'auto_duplicates'
  );

  // Step-by-step mobile Back navigation inside InventoryScreen
  useBackHandler(
    Boolean(viewerProduct),
    () => setViewerProduct(null),
    110
  );
  useBackHandler(
    isAuditModalOpen,
    () => setIsAuditModalOpen(false),
    90
  );
  useBackHandler(
    isMergeModalOpen,
    () => setIsMergeModalOpen(false),
    90
  );
  useBackHandler(
    showBulkCategoryModal,
    () => setShowBulkCategoryModal(false),
    90
  );
  useBackHandler(
    showBulkDeleteConfirm,
    () => setShowBulkDeleteConfirm(false),
    90
  );
  useBackHandler(
    isSelectionMode || selectedIds.size > 0,
    () => {
      setIsSelectionMode(false);
      setSelectedIds(new Set());
    },
    65
  );

  // Auto-detect duplicate groups by removing spaces and converting to lowercase
  const autoDuplicateGroups = useMemo(() => findAutoDuplicateGroups(products), [products]);
  const selectedProductsList = useMemo(
    () => products.filter((p) => selectedIds.has(p.id)),
    [products, selectedIds]
  );

  // Long-press timer & touch start coords refs (tolerates small finger jitter on mobile)
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);
  const touchStartCoordsRef = useRef<{ x: number; y: number } | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    });
    return Array.from(set);
  }, [products]);

  const allAvailableCategories = useMemo(() => {
    const set = new Set<string>(categories);
    PRESET_CATEGORIES.forEach((c) => set.add(c));
    return Array.from(set);
  }, [categories]);

  const filteredProducts = useMemo(() => {
    let list = [...products];
    if (filterLowStockOnly) {
      list = list.filter((p) => isLowStock(p.totalPieces, p.lowStockThresholdPieces));
    }
    if (selectedCategory !== 'all') {
      list = list.filter((p) => p.category === selectedCategory);
    }
    if (searchQuery.trim()) {
      list = list.filter((p) =>
        matchesSpaceInsensitive(searchQuery, p.name, p.hindiName, p.category, p.barcode)
      );
    }

    if (sortBy === 'stock_asc') {
      list.sort((a, b) => a.totalPieces - b.totalPieces);
    } else if (sortBy === 'name_asc') {
      list.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })
      );
    }

    return list;
  }, [products, filterLowStockOnly, selectedCategory, searchQuery, sortBy]);

  // Overall totals
  let totalGodownBoxes = 0;
  let totalGodownLadi = 0;
  products.forEach((p) => {
    totalGodownLadi += p.totalPieces;
    const { cartons } = decomposePieces(p.totalPieces, p.packSize);
    totalGodownBoxes += cartons;
  });

  const lowStockCount = products.filter((p) =>
    isLowStock(p.totalPieces, p.lowStockThresholdPieces)
  ).length;

  // Toggle selection of a single product
  const toggleSelectProduct = (productId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      if (next.size === 0) {
        setShowBulkDeleteConfirm(false);
        setShowBulkCategoryModal(false);
      }
      return next;
    });
  };

  // Exit selection mode completely
  const exitSelectionMode = () => {
    setIsSelectionMode(false);
    setSelectedIds(new Set());
    setShowBulkDeleteConfirm(false);
    setShowBulkCategoryModal(false);
    setCustomCategoryInput('');
  };

  // Select All / Deselect All currently filtered products
  const handleToggleSelectAll = () => {
    const allFilteredSelected =
      filteredProducts.length > 0 &&
      filteredProducts.every((p) => selectedIds.has(p.id));

    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      const next = new Set(selectedIds);
      filteredProducts.forEach((p) => next.add(p.id));
      setSelectedIds(next);
    }
  };

  // Long-press handlers for hold-to-select (with touch movement tolerance so holding works smoothly on mobile)
  const handlePressStart = (productId: string, clientX?: number, clientY?: number) => {
    longPressTriggeredRef.current = false;
    if (clientX !== undefined && clientY !== undefined) {
      touchStartCoordsRef.current = { x: clientX, y: clientY };
    } else {
      touchStartCoordsRef.current = null;
    }
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setIsSelectionMode(true);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.add(productId);
        return next;
      });
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(45);
        } catch {
          // ignore vibration errors
        }
      }
    }, 420);
  };

  const handleTouchMoveCheck = (e: React.TouchEvent) => {
    if (!longPressTimerRef.current || !touchStartCoordsRef.current) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = Math.abs(touch.clientX - touchStartCoordsRef.current.x);
    const dy = Math.abs(touch.clientY - touchStartCoordsRef.current.y);
    // Only cancel hold if finger actually scrolled/moved more than 14px
    if (dx > 14 || dy > 14) {
      handlePressCancel();
    }
  };

  const handlePressCancel = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartCoordsRef.current = null;
  };

  // Trigger Merge Modal from either Top Merge Icon or Multi-Select Panel
  const handleTriggerMergeAction = () => {
    if (isSelectionMode && selectedIds.size >= 2) {
      setMergeModalMode('manual');
      setIsMergeModalOpen(true);
      return;
    }

    if (isSelectionMode && selectedIds.size < 2) {
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'कम से कम 2 आइटम चुनें' : 'Select at Least 2 Items',
        message:
          lang === 'hi'
            ? 'स्टॉक मर्ज करने के लिए कृपया कम से कम 2 आइटम पर क्लिक करके सिलेक्ट करें।'
            : 'Please tap at least 2 items to merge their stocks together.',
      });
      return;
    }

    // When not in selection mode: if auto-duplicates exist, open Auto-Duplicates Review Modal; otherwise open modal / start select mode
    if (autoDuplicateGroups.length > 0) {
      setMergeModalMode('auto_duplicates');
      setIsMergeModalOpen(true);
    } else {
      setIsSelectionMode(true);
      showToast({
        type: 'info',
        title: lang === 'hi' ? 'मर्ज करने के लिए 2+ स्टॉक चुनें' : 'Select 2+ Stocks to Merge',
        message:
          lang === 'hi'
            ? 'जिन 2 आइटम्स का स्टॉक मर्ज करना है उन पर टैप करें और ऊपर "Merge" दबाएं।'
            : 'Tap 2 or more items that you want to merge, then tap "Merge".',
      });
    }
  };

  // Apply bulk category update
  const handleApplyBulkCategory = (categoryName: string) => {
    const trimmed = categoryName.trim();
    if (!trimmed || selectedIds.size === 0) return;
    const idsArray = Array.from(selectedIds);
    if (onBulkUpdateCategory) {
      onBulkUpdateCategory(idsArray, trimmed);
    }
    exitSelectionMode();
  };

  // Confirm bulk delete
  const handleConfirmBulkDelete = () => {
    if (selectedIds.size === 0) return;
    const idsArray = Array.from(selectedIds);
    if (onBulkDeleteProducts) {
      onBulkDeleteProducts(idsArray);
    } else if (onDeleteProduct) {
      idsArray.forEach((id) => onDeleteProduct(id));
    }
    exitSelectionMode();
  };

  return (
    <div className="space-y-3 pb-28">
      {/* Top Inventory Summary Bar */}
      <div className="bg-gradient-to-r from-blue-700 to-indigo-800 rounded-2xl p-4 text-white shadow-md">
        <div className="flex items-center justify-between gap-2.5 flex-wrap">
          <div className="min-w-0 flex-1">
            <span className="text-[10px] font-bold text-blue-200 uppercase tracking-wide block">
              {lang === 'hi' ? 'गोदाम स्टॉक (Godown Inventory)' : 'Godown Stock Summary'}
            </span>
            <h2 className="text-xl font-black mt-0.5 tracking-tight whitespace-nowrap">
              {totalGodownBoxes}{' '}
              <span className="text-xs font-normal text-blue-200">
                {lang === 'hi' ? 'बॉक्स' : 'Boxes'}
              </span>
            </h2>
            <div className="text-xs text-blue-100 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="whitespace-nowrap">{products.length} Products</span>
              <span>•</span>
              <span className="whitespace-nowrap">{totalGodownLadi.toLocaleString('en-IN')} Total Ladi</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setAuditScopedIds(undefined);
                setIsAuditModalOpen(true);
              }}
              className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-2.5 py-2 rounded-xl shadow-md active:scale-95 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title={
                lang === 'hi'
                  ? 'गोदाम का भौतिक स्टॉक गिनें व मिलान करें'
                  : 'Perform manual physical stock audit & log adjustments'
              }
            >
              <ClipboardCheck className="w-4 h-4 text-slate-900 shrink-0" />
              <span>{lang === 'hi' ? 'स्टॉक ऑडिट' : 'Stock Audit'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddProduct}
              className="bg-white text-blue-900 font-black text-xs px-2.5 py-2 rounded-xl shadow-md active:scale-95 transition flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 text-blue-600 shrink-0" />
              <span>{lang === 'hi' ? 'नया आइटम' : 'Add Item'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Search & Quick Filters */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3 shadow-2xs space-y-2.5">
        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder={
              lang === 'hi'
                ? 'प्रोडक्ट, कैटेगरी या बारकोड खोजें...'
                : 'Search product, category, or barcode...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-8 py-2 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:border-blue-500"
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

        {/* Quick Filter Badges */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setFilterLowStockOnly(!filterLowStockOnly)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 shrink-0 transition active:scale-95 ${
              filterLowStockOnly
                ? 'bg-rose-600 text-white shadow-xs'
                : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100'
            }`}
          >
            <AlertTriangle className="w-3 h-3" />
            <span>
              {lang === 'hi' ? 'कम स्टॉक' : 'Low Stock'} ({lowStockCount})
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedCategory('all');
              setFilterLowStockOnly(false);
            }}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 transition active:scale-95 ${
              selectedCategory === 'all' && !filterLowStockOnly
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {lang === 'hi' ? 'सभी कैटेगरी (All)' : 'All Categories'}
          </button>

          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setSelectedCategory(cat);
                setFilterLowStockOnly(false);
              }}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 transition active:scale-95 ${
                selectedCategory === cat && !filterLowStockOnly
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Sort By Controls: Stock Level (Low-to-High) & Product Name (A-Z) */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-700/70 flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wide flex items-center gap-1 shrink-0">
            <ArrowUpDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
            <span>{lang === 'hi' ? 'क्रमबद्ध करें (Sort By):' : 'Sort By:'}</span>
          </span>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSortBy((prev) => (prev === 'stock_asc' ? 'default' : 'stock_asc'))}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 transition active:scale-95 ${
                sortBy === 'stock_asc'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <ArrowUpNarrowWide className="w-3.5 h-3.5" />
              <span>
                {lang === 'hi' ? 'स्टॉक (कम → ज़्यादा)' : 'Stock Level (Low-to-High)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSortBy((prev) => (prev === 'name_asc' ? 'default' : 'name_asc'))}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 transition active:scale-95 ${
                sortBy === 'name_asc'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <ArrowDownAZ className="w-3.5 h-3.5" />
              <span>
                {lang === 'hi' ? 'नाम (A-Z)' : 'Product Name (A-Z)'}
              </span>
            </button>

            {sortBy !== 'default' && (
              <button
                type="button"
                onClick={() => setSortBy('default')}
                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition"
                title={lang === 'hi' ? 'सॉर्ट हटाएं' : 'Reset Sort'}
              >
                {lang === 'hi' ? 'रीसेट' : 'Reset'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Multi-Select Action Panel (Active when holding an item or tapping Select) */}
      {isSelectionMode && (
        <div className="sticky top-2 z-30 bg-slate-900 text-white rounded-2xl p-3 shadow-xl border border-blue-500/40 space-y-2.5 animate-in fade-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-black text-xs">
                {selectedIds.size} {lang === 'hi' ? 'चयनित' : 'Selected'}
              </span>
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-blue-300 font-bold text-[11px] border border-slate-700 transition active:scale-95"
              >
                {filteredProducts.length > 0 &&
                filteredProducts.every((p) => selectedIds.has(p.id))
                  ? lang === 'hi'
                    ? 'सब अनसेलेक्ट करें'
                    : 'Unselect All'
                  : lang === 'hi'
                  ? `सभी चुनें (${filteredProducts.length})`
                  : `Select All (${filteredProducts.length})`}
              </button>
            </div>

            <button
              type="button"
              onClick={exitSelectionMode}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1 transition"
            >
              <X className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'बंद करें' : 'Done'}</span>
            </button>
          </div>

          {/* Primary Bulk Buttons: Merge Selected, Stock Audit Selected, Add to Category & Delete Selected */}
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={handleTriggerMergeAction}
              className={`py-2 px-1.5 rounded-xl font-black text-xs flex items-center justify-center gap-1 transition active:scale-95 ${
                selectedIds.size >= 2
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm ring-2 ring-indigo-400/50'
                  : 'bg-slate-800 text-indigo-300 border border-indigo-500/40 hover:bg-slate-700'
              }`}
              title={
                lang === 'hi'
                  ? 'चुने गए 2+ आइटम्स का स्टॉक मर्ज करें'
                  : 'Merge selected stocks into one item'
              }
            >
              <GitMerge className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {lang === 'hi'
                  ? `मर्ज (${selectedIds.size})`
                  : `Merge (${selectedIds.size})`}
              </span>
            </button>

            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => {
                setAuditScopedIds(Array.from(selectedIds));
                setIsAuditModalOpen(true);
                exitSelectionMode();
              }}
              className={`py-2 px-1.5 rounded-xl font-black text-xs flex items-center justify-center gap-1 transition active:scale-95 ${
                selectedIds.size === 0
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-sm'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {lang === 'hi' ? 'ऑडिट' : 'Audit'}
              </span>
            </button>

            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => {
                setShowBulkCategoryModal((prev) => !prev);
                setShowBulkDeleteConfirm(false);
              }}
              className={`py-2 px-1.5 rounded-xl font-black text-xs flex items-center justify-center gap-1 transition active:scale-95 ${
                selectedIds.size === 0
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-sm'
              }`}
            >
              <FolderPlus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {lang === 'hi' ? 'कैटेगरी' : 'Category'}
              </span>
            </button>

            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => {
                setShowBulkDeleteConfirm((prev) => !prev);
                setShowBulkCategoryModal(false);
              }}
              className={`py-2 px-1.5 rounded-xl font-black text-xs flex items-center justify-center gap-1 transition active:scale-95 ${
                selectedIds.size === 0
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-rose-600 hover:bg-rose-500 text-white shadow-sm'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {lang === 'hi'
                  ? `हटाएं (${selectedIds.size})`
                  : `Delete (${selectedIds.size})`}
              </span>
            </button>
          </div>

          {/* Inline Bulk Category Picker Drawer */}
          {showBulkCategoryModal && selectedIds.size > 0 && (
            <div className="p-3 bg-slate-800/95 rounded-xl border border-blue-500/30 space-y-2.5 animate-in fade-in">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-blue-300 uppercase tracking-wide flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" />
                  {lang === 'hi'
                    ? `${selectedIds.size} आइटम के लिए कैटेगरी चुनें या नई बनाएं:`
                    : `Select or create category for ${selectedIds.size} items:`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowBulkCategoryModal(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Existing & Preset Category Pills */}
              <div className="flex flex-wrap gap-1.5">
                {allAvailableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleApplyBulkCategory(cat)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-blue-600 text-white text-xs font-bold transition active:scale-95 flex items-center gap-1 border border-slate-600"
                  >
                    <Tag className="w-3 h-3 text-blue-300" />
                    <span>{cat}</span>
                  </button>
                ))}
              </div>

              {/* Custom New Category Input */}
              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={customCategoryInput}
                  onChange={(e) => setCustomCategoryInput(e.target.value)}
                  placeholder={
                    lang === 'hi'
                      ? 'या नई कैटेगरी का नाम लिखें (जैसे: Namkeen)...'
                      : 'Or type new category name...'
                  }
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-blue-400"
                />
                <button
                  type="button"
                  disabled={!customCategoryInput.trim()}
                  onClick={() => handleApplyBulkCategory(customCategoryInput)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-500 text-white font-black text-xs rounded-lg transition active:scale-95 shrink-0"
                >
                  {lang === 'hi' ? 'जोड़ें' : 'Save'}
                </button>
              </div>
            </div>
          )}

          {/* Inline Bulk Delete Confirmation */}
          {showBulkDeleteConfirm && selectedIds.size > 0 && (
            <div className="p-3 bg-rose-950/90 border border-rose-500/50 rounded-xl flex items-center justify-between gap-2 animate-in fade-in">
              <div className="min-w-0 flex-1">
                <span className="text-xs font-black text-rose-200 block">
                  {lang === 'hi'
                    ? `क्या आप चुने गए ${selectedIds.size} आइटम हमेशा के लिए हटाना चाहते हैं?`
                    : `Permanently delete ${selectedIds.size} selected items?`}
                </span>
                <span className="text-[10px] text-rose-300">
                  {lang === 'hi'
                    ? 'यह सामान गोदाम मास्टर से हट जाएगा।'
                    : 'These items will be removed from product master.'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleConfirmBulkDelete}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-black text-xs rounded-lg shadow-xs active:scale-95 transition"
                >
                  {lang === 'hi' ? 'हाँ, हटाएं' : 'Yes, Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkDeleteConfirm(false)}
                  className="px-2.5 py-1.5 bg-slate-800 text-slate-300 font-bold text-xs rounded-lg active:scale-95 transition"
                >
                  {lang === 'hi' ? 'रद्द' : 'Cancel'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Auto-Detected Duplicate Items Alert Banner (Same Name Ignoring Spaces & Case) */}
      {autoDuplicateGroups.length > 0 && (
        <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-300 dark:border-amber-700 flex items-center justify-between gap-2.5 shadow-2xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <GitMerge className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-amber-950 dark:text-amber-200 truncate">
                {lang === 'hi'
                  ? `${autoDuplicateGroups.length} डुप्लीकेट नाम वाले आइटम मिले!`
                  : `${autoDuplicateGroups.length} Duplicate Item Groups Found!`}
              </div>
              <div className="text-[10px] text-amber-800 dark:text-amber-300 font-semibold truncate">
                {lang === 'hi'
                  ? 'Small/Capital व Extra Space मैच हुआ — नाम रिव्यू करके मर्ज करें'
                  : 'Matched ignoring case & spaces — Review name & merge'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMergeModalMode('auto_duplicates');
              setIsMergeModalOpen(true);
            }}
            className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shrink-0 flex items-center gap-1 shadow-xs active:scale-95 transition"
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'रिव्यू व मर्ज' : 'Review & Merge'}</span>
          </button>
        </div>
      )}

      {/* Products List / Grid Section */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wide block truncate">
              {lang === 'hi' ? 'स्टॉक सूची (Products)' : 'Products'} ({filteredProducts.length})
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
              {lang === 'hi'
                ? 'Hold करें सिलेक्ट व मर्ज के लिए'
                : 'Hold item to select & merge'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Single View Switcher Icon: Shows Grid icon when in List view, and List icon when in Grid view */}
            <button
              type="button"
              onClick={() => handleToggleViewMode(viewMode === 'list' ? 'grid' : 'list')}
              className="p-1.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-blue-600 dark:text-blue-400 border border-slate-300/60 dark:border-slate-700 transition active:scale-95 flex items-center justify-center"
              title={
                viewMode === 'list'
                  ? lang === 'hi'
                    ? 'ग्रिड व्यू में बदलें (Grid View)'
                    : 'Switch to Grid View'
                  : lang === 'hi'
                  ? 'लिस्ट व्यू में बदलें (List View)'
                  : 'Switch to List View'
              }
              aria-label={viewMode === 'list' ? 'Switch to Grid View' : 'Switch to List View'}
            >
              {viewMode === 'list' ? (
                <LayoutGrid className="w-4 h-4" />
              ) : (
                <List className="w-4 h-4" />
              )}
            </button>

            {/* Merge Icon Button in Inventory */}
            <button
              type="button"
              onClick={handleTriggerMergeAction}
              className={`px-2 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 border ${
                isSelectionMode && selectedIds.size >= 2
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                  : autoDuplicateGroups.length > 0
                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-amber-400 dark:border-amber-700'
                  : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100'
              }`}
              title={
                lang === 'hi'
                  ? 'डुप्लीकेट या चुने गए 2 स्टॉक मर्ज करें'
                  : 'Merge duplicate or selected stocks'
              }
            >
              <GitMerge className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'hi' ? 'मर्ज' : 'Merge'}</span>
              {isSelectionMode && selectedIds.size >= 2 ? (
                <span className="px-1.5 py-0.2 rounded-full bg-white text-indigo-700 text-[9px] font-black">
                  {selectedIds.size}
                </span>
              ) : autoDuplicateGroups.length > 0 ? (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white text-[9px] font-black">
                  {autoDuplicateGroups.length}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => {
                if (isSelectionMode) {
                  exitSelectionMode();
                } else {
                  setIsSelectionMode(true);
                }
              }}
              className={`px-2 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95 ${
                isSelectionMode
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isSelectionMode
                  ? lang === 'hi'
                    ? 'बंद'
                    : 'Exit'
                  : 'Select'}
              </span>
            </button>
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="bg-white dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center text-slate-500 space-y-2">
            <Boxes className="w-10 h-10 mx-auto text-slate-300" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
              No products found matching filters.
            </p>
            <button
              type="button"
              onClick={onOpenAddProduct}
              className="text-xs text-blue-600 font-bold hover:underline"
            >
              + Create New Product
            </button>
          </div>
        ) : (
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3'
                : 'space-y-2'
            }
          >
            {filteredProducts.map((product) => {
              const { cartons: boxes, loosePieces: looseLadi } = decomposePieces(
                product.totalPieces,
                product.packSize
              );
              const lowStock = isLowStock(
                product.totalPieces,
                product.lowStockThresholdPieces
              );
              const isZero = product.totalPieces <= 0;
              const isSelected = selectedIds.has(product.id);
              const productImages = getProductImages(product);
              const coverImg = productImages[0];

              if (!isSelectionMode && deletingProductId === product.id) {
                return (
                  <div
                    key={product.id}
                    className={`p-2.5 bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-800 rounded-xl flex items-center justify-between gap-2 shadow-xs animate-in fade-in ${
                      viewMode === 'grid' ? 'col-span-2 sm:col-span-3 md:col-span-4' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-black text-rose-900 dark:text-rose-200 block break-words">
                        Delete {product.name}?
                      </span>
                      <span className="text-[10px] text-rose-700 dark:text-rose-400">
                        {lang === 'hi'
                          ? 'यह सामान इन्वेंटरी से हमेशा के लिए हट जाएगा।'
                          : 'This will be permanently removed from master.'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onDeleteProduct) onDeleteProduct(product.id);
                          setDeletingProductId(null);
                        }}
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-lg shadow-xs active:scale-95 transition"
                      >
                        {lang === 'hi' ? 'हटाएं' : 'Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeletingProductId(null);
                        }}
                        className="px-2.5 py-1.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-lg active:scale-95 transition"
                      >
                        {lang === 'hi' ? 'रद्द' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                );
              }

              // GRID VIEW CARD (Catalog Style Top Photo Card + All Inventory Details)
              if (viewMode === 'grid') {
                return (
                  <div
                    key={product.id}
                    onTouchStart={(e) => {
                      const touch = e.touches[0];
                      handlePressStart(product.id, touch?.clientX, touch?.clientY);
                    }}
                    onTouchEnd={handlePressCancel}
                    onTouchCancel={handlePressCancel}
                    onTouchMove={handleTouchMoveCheck}
                    onMouseDown={(e) => {
                      if (e.button !== 0) return;
                      handlePressStart(product.id, e.clientX, e.clientY);
                    }}
                    onMouseUp={handlePressCancel}
                    onMouseLeave={handlePressCancel}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      handlePressCancel();
                      setIsSelectionMode(true);
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        next.add(product.id);
                        return next;
                      });
                    }}
                    onClick={() => {
                      if (longPressTriggeredRef.current) {
                        longPressTriggeredRef.current = false;
                        return;
                      }
                      if (isSelectionMode) {
                        toggleSelectProduct(product.id);
                      } else {
                        onSelectProduct(product);
                      }
                    }}
                    className={`rounded-2xl border overflow-hidden flex flex-col justify-between cursor-pointer transition select-none shadow-2xs hover:shadow-md ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30 border-2 border-blue-600 ring-1 ring-blue-500/30'
                        : lowStock
                        ? 'bg-white dark:bg-slate-800 border-rose-300 dark:border-rose-800'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                    }`}
                  >
                    <div>
                      {/* Top Product Photo Area (Catalog Grid Style) */}
                      <div className="relative h-36 sm:h-40 w-full bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-hidden group">
                        {coverImg ? (
                          <img
                            src={coverImg}
                            alt={product.name}
                            onClick={(e) => {
                              if (!isSelectionMode) {
                                e.stopPropagation();
                                setViewerProduct(product);
                              }
                            }}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-slate-800 to-slate-900 text-white">
                            <Package className="w-8 h-8 text-emerald-400 mb-1.5" />
                            <span className="text-xs font-black leading-snug break-words">
                              {product.name}
                            </span>
                          </div>
                        )}

                        {/* Top-Left: Multi-Select Checkbox or Multi-Photo Count Badge */}
                        {isSelectionMode ? (
                          <div className="absolute top-2 left-2 z-10">
                            {isSelected ? (
                              <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow">
                                <CheckSquare className="w-4 h-4" />
                              </div>
                            ) : (
                              <div className="w-6 h-6 rounded-lg bg-black/50 border-2 border-white/80 flex items-center justify-center" />
                            )}
                          </div>
                        ) : productImages.length > 1 ? (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-black">
                            {productImages.length} {lang === 'hi' ? 'फोटो' : 'Photos'}
                          </span>
                        ) : null}

                        {/* Top-Right: Low Stock Alert Badge */}
                        {lowStock && (
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-black uppercase shadow">
                            Low Stock
                          </span>
                        )}

                        {/* Bottom-Left on Photo: Pack Size Pill */}
                        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-emerald-950/85 text-emerald-300 border border-emerald-500/40 text-[9px] font-extrabold backdrop-blur-2xs">
                          1 Box = {product.packSize} Ladi
                        </span>

                        {/* Bottom-Right on Photo: Zoom Photo or Upload Photo Button */}
                        {!isSelectionMode && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (coverImg) {
                                setViewerProduct(product);
                              } else if (onUpdateProductImage) {
                                setPhotoUploadTargetProduct(product);
                                quickPhotoInputRef.current?.click();
                              } else {
                                onSelectProduct(product);
                              }
                            }}
                            className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/65 hover:bg-black/80 text-white transition active:scale-95"
                            title={
                              coverImg
                                ? lang === 'hi'
                                  ? 'फोटो ज़ूम करें'
                                  : 'Zoom Photo'
                                : lang === 'hi'
                                ? 'फोटो लगाएं'
                                : 'Set Product Image'
                            }
                          >
                            {coverImg ? (
                              <ZoomIn className="w-3.5 h-3.5" />
                            ) : (
                              <Camera className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {/* Product Details Section (All Inventory Details Included) */}
                      <div className="p-2.5 space-y-1">
                        {/* Category */}
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] font-bold text-blue-600 dark:text-blue-400 uppercase truncate">
                            {product.category || 'General'}
                          </span>
                        </div>

                        {/* Product Name & Optional Hindi Name */}
                        <h4
                          className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug break-words"
                          title={product.name}
                        >
                          {product.name}
                        </h4>
                        {product.hindiName && (
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block leading-snug break-words">
                            {product.hindiName}
                          </span>
                        )}

                        {/* Stock Details: Boxes + Loose Ladi & Total Ladi */}
                        <div className="pt-0.5">
                          <div
                            className={`text-xs font-black ${
                              isZero
                                ? 'text-rose-500'
                                : lowStock
                                ? 'text-amber-500'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {boxes} Box + {looseLadi} Ladi
                          </div>
                          <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            ({product.totalPieces} Total Ladi)
                          </div>
                        </div>

                        {/* Sale Price Details: Box & Ladi */}
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold pt-0.5">
                          Sale:{' '}
                          <strong className="text-slate-900 dark:text-white font-black">
                            ₹{product.salePriceCarton}
                          </strong>
                          /Box •{' '}
                          <strong className="text-slate-900 dark:text-white font-black">
                            ₹{product.salePricePiece}
                          </strong>
                          /Ladi
                        </div>
                      </div>
                    </div>

                    {/* Bottom Action Bar: + Stock Button & Red Delete Icon */}
                    {!isSelectionMode && (
                      <div
                        className="px-2.5 pb-2.5 flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenAddStock) {
                              onOpenAddStock(product);
                            } else {
                              onSelectProduct(product);
                            }
                          }}
                          className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1 transition active:scale-95 shadow-2xs"
                          title={
                            lang === 'hi'
                              ? 'स्टॉक जोड़ें व भाव सेट करें'
                              : 'Add Stock & Prices'
                          }
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{lang === 'hi' ? 'स्टॉक' : 'Stock'}</span>
                        </button>

                        {onDeleteProduct && (
                          <button
                            type="button"
                            onClick={() => setDeletingProductId(product.id)}
                            className="p-2 text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/80 rounded-xl transition active:scale-95 shrink-0"
                            title={lang === 'hi' ? 'सामान हटाएं (Delete)' : 'Delete Item'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              // LIST VIEW ROW: Left Image spanning full height of all rows + 4 structured rows on the right
              return (
                <div
                  key={product.id}
                  onTouchStart={(e) => {
                    const touch = e.touches[0];
                    handlePressStart(product.id, touch?.clientX, touch?.clientY);
                  }}
                  onTouchEnd={handlePressCancel}
                  onTouchCancel={handlePressCancel}
                  onTouchMove={handleTouchMoveCheck}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    handlePressStart(product.id, e.clientX, e.clientY);
                  }}
                  onMouseUp={handlePressCancel}
                  onMouseLeave={handlePressCancel}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    handlePressCancel();
                    setIsSelectionMode(true);
                    setSelectedIds((prev) => {
                      const next = new Set(prev);
                      next.add(product.id);
                      return next;
                    });
                  }}
                  onClick={() => {
                    if (longPressTriggeredRef.current) {
                      longPressTriggeredRef.current = false;
                      return;
                    }
                    if (isSelectionMode) {
                      toggleSelectProduct(product.id);
                    } else {
                      onSelectProduct(product);
                    }
                  }}
                  className={`bg-white dark:bg-slate-800 border rounded-2xl p-3 shadow-2xs cursor-pointer transition select-none flex items-stretch gap-3 ${
                    isSelected
                      ? 'border-2 border-blue-600 bg-blue-50/50 dark:bg-blue-950/30 ring-1 ring-blue-500/30'
                      : lowStock
                      ? 'border-rose-300/80 bg-rose-50/15 dark:border-rose-800/80'
                      : 'border-slate-200 dark:border-slate-700/80 hover:border-blue-400'
                  }`}
                >
                  {/* Selection Checkbox when in Multi-Select Mode */}
                  {isSelectionMode && (
                    <div className="shrink-0 flex items-center">
                      {isSelected ? (
                        <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-2xs">
                          <CheckSquare className="w-4 h-4" />
                        </div>
                      ) : (
                        <div className="w-6 h-6 rounded-lg border-2 border-slate-300 dark:border-slate-600 text-slate-400 flex items-center justify-center">
                          <Square className="w-4 h-4 opacity-0" />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Left Side: Product Image matching full height of all rows */}
                  <div className="w-24 sm:w-28 shrink-0 self-stretch flex">
                    {productImages.length > 0 ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewerProduct(product);
                        }}
                        className="w-full h-full min-h-[104px] rounded-xl overflow-hidden border-2 border-emerald-400 dark:border-emerald-600 bg-white relative group shadow-2xs block"
                        title={
                          lang === 'hi'
                            ? 'फोटो देखने के लिए क्लिक करें'
                            : 'Tap to view product photo'
                        }
                      >
                        <img
                          src={productImages[0]}
                          alt={product.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition"
                        />
                        {productImages.length > 1 && (
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[9px] font-black leading-tight shadow">
                            {productImages.length}
                          </span>
                        )}
                        <span className="absolute bottom-1 right-1 w-5 h-5 rounded-md bg-black/65 text-white flex items-center justify-center">
                          <ZoomIn className="w-3 h-3" />
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onUpdateProductImage) {
                            setPhotoUploadTargetProduct(product);
                            quickPhotoInputRef.current?.click();
                          } else {
                            onSelectProduct(product);
                          }
                        }}
                        className="w-full h-full min-h-[104px] rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900/60 hover:border-blue-500 hover:text-blue-600 text-slate-400 flex flex-col items-center justify-center gap-1 transition active:scale-95"
                        title={lang === 'hi' ? 'फोटो लगाएं' : 'Set Product Image'}
                      >
                        <Camera className="w-5 h-5" />
                        <span className="text-[10px] font-extrabold">
                          {lang === 'hi' ? '+ फोटो' : 'Photo'}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Right Side: 4 Structured Rows */}
                  <div className="min-w-0 flex-1 flex flex-col justify-between gap-1.5">
                    {/* Row 1: Product Name + Category / Low Stock Badge */}
                    <div className="flex items-start justify-between gap-1.5 flex-wrap">
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug break-words min-w-0">
                        {product.name}
                      </h4>
                      <div className="flex items-center gap-1 shrink-0 max-w-full">
                        {product.category && (
                          <span className="px-2 py-0.5 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-bold rounded-md max-w-[115px] truncate whitespace-nowrap">
                            {product.category}
                          </span>
                        )}
                        {lowStock && (
                          <span className="px-1.5 py-0.5 bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 text-[9px] font-black rounded-md uppercase whitespace-nowrap">
                            Low
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Row 2: Stock & 1 Box = X Ladi */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`text-xs font-black ${
                          isZero
                            ? 'text-rose-500'
                            : lowStock
                            ? 'text-amber-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {boxes} Box + {looseLadi} Ladi
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        ({product.totalPieces} Ladi)
                      </span>
                      <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                        1 Box = {product.packSize} Ladi
                      </span>
                    </div>

                    {/* Row 3: Price */}
                    <div className="text-xs text-slate-600 dark:text-slate-400 font-semibold">
                      Sale:{' '}
                      <strong className="text-slate-900 dark:text-white font-black">
                        ₹{product.salePriceCarton}
                      </strong>
                      /Box •{' '}
                      <strong className="text-slate-900 dark:text-white font-black">
                        ₹{product.salePricePiece}
                      </strong>
                      /Ladi
                    </div>

                    {/* Row 4: + Stock Button & Red Delete Icon */}
                    {!isSelectionMode && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onOpenAddStock) {
                                onOpenAddStock(product);
                              } else {
                                onSelectProduct(product);
                              }
                            }}
                            className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-400/80 dark:border-emerald-700 text-xs font-extrabold rounded-xl shadow-2xs active:scale-95 transition flex items-center gap-1"
                            title={
                              lang === 'hi'
                                ? 'स्टॉक जोड़ें व भाव सेट करें'
                                : 'Add Stock & Prices'
                            }
                          >
                            <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>{lang === 'hi' ? 'स्टॉक' : 'Stock'}</span>
                          </button>

                          {onDeleteProduct && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeletingProductId(product.id);
                              }}
                              className="p-1.5 text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/80 rounded-xl transition active:scale-95"
                              title={lang === 'hi' ? 'सामान हटाएं (Delete)' : 'Delete Item'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hidden File Input for 1-Tap Product Photo Upload from Inventory Card */}
      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleQuickPhotoSelected}
        className="hidden"
      />

      {/* Full-Screen Customer Showcase Lightbox when clicking a Product Image */}
      <ProductImageViewerModal
        product={
          viewerProduct
            ? products.find((p) => p.id === viewerProduct.id) || viewerProduct
            : null
        }
        isOpen={Boolean(viewerProduct)}
        onClose={() => setViewerProduct(null)}
        onUpdateImage={onUpdateProductImage}
        lang={lang}
      />

      {/* Physical Stock Audit Modal */}
      <StockAuditModal
        isOpen={isAuditModalOpen}
        onClose={() => {
          setIsAuditModalOpen(false);
          setAuditScopedIds(undefined);
        }}
        products={products}
        movements={movements}
        initialSelectedIds={auditScopedIds}
        onCommitAudit={(adjustments, auditNote) => {
          if (onCommitStockAudit) {
            onCommitStockAudit(adjustments, auditNote);
          }
        }}
        lang={lang}
      />

      {/* Merge Products Review Modal (Auto-Duplicates & Manual Multi-Select) */}
      <MergeProductsModal
        isOpen={isMergeModalOpen}
        onClose={() => setIsMergeModalOpen(false)}
        mode={mergeModalMode}
        selectedProducts={selectedProductsList}
        duplicateGroups={autoDuplicateGroups}
        onConfirmMergeGroups={(groups) => {
          if (onMergeProductGroups) {
            onMergeProductGroups(groups);
          }
          if (mergeModalMode === 'manual') {
            exitSelectionMode();
          }
        }}
        onStartManualSelectMode={() => {
          setIsSelectionMode(true);
          showToast({
            type: 'info',
            title:
              lang === 'hi'
                ? 'मर्ज करने के लिए 2+ आइटम चुनें'
                : 'Select 2+ Items to Merge',
            message:
              lang === 'hi'
                ? 'जिन आइटम्स को मर्ज करना है उन पर क्लिक करें और ऊपर "Merge" दबाएं।'
                : 'Tap 2 or more items to select them, then tap "Merge".',
          });
        }}
        lang={lang}
      />
    </div>
  );
};
