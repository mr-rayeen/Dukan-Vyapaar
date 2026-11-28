import React, { useState, useMemo, useEffect } from 'react';
import { Product, StockMovement } from '../../types';
import { decomposePieces } from '../../utils/stockLogic';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import {
  X,
  ClipboardCheck,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
  History,
  Boxes,
  Plus,
  Minus,
  FileText,
  Sparkles,
} from 'lucide-react';

export interface StockAuditAdjustmentItem {
  productId: string;
  physicalTotalPieces: number;
  note?: string;
}

interface StockAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  movements: StockMovement[];
  initialSelectedIds?: string[];
  onCommitAudit: (adjustments: StockAuditAdjustmentItem[], auditNote?: string) => void;
  lang: 'hi' | 'en';
}

interface DraftCountState {
  boxes: number;
  looseLadi: number;
  totalPieces: number;
  verifiedMatch: boolean;
  itemNote: string;
}

export const StockAuditModal: React.FC<StockAuditModalProps> = ({
  isOpen,
  onClose,
  products,
  movements,
  initialSelectedIds,
  onCommitAudit,
  lang,
}) => {
  const [activeView, setActiveView] = useState<'count' | 'history'>('count');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [auditFilter, setAuditFilter] = useState<'all' | 'changed' | 'verified'>('all');
  const [globalAuditNote, setGlobalAuditNote] = useState('');

  // Map of productId -> physical count draft
  const [draftCounts, setDraftCounts] = useState<Record<string, DraftCountState>>({});

  // Initialize draft counts from system stock whenever modal opens
  useEffect(() => {
    if (isOpen) {
      const initialMap: Record<string, DraftCountState> = {};
      products.forEach((p) => {
        const { cartons, loosePieces } = decomposePieces(p.totalPieces, p.packSize);
        initialMap[p.id] = {
          boxes: cartons,
          looseLadi: loosePieces,
          totalPieces: p.totalPieces,
          verifiedMatch: false,
          itemNote: '',
        };
      });
      setDraftCounts(initialMap);
      setSearchQuery('');
      setSelectedCategory('all');
      setAuditFilter('all');
      setGlobalAuditNote('');
      setActiveView('count');
    }
  }, [isOpen, products]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    });
    return Array.from(set);
  }, [products]);

  // Target products to show in audit (if initialSelectedIds provided and non-empty, scope or highlight)
  const scopedProducts = useMemo(() => {
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      const idSet = new Set(initialSelectedIds);
      return products.filter((p) => idSet.has(p.id));
    }
    return products;
  }, [products, initialSelectedIds]);

  // Helpers to update a product's physical boxes or loose ladi
  const updatePhysicalBoxesAndLadi = (
    product: Product,
    newBoxes: number,
    newLooseLadi: number
  ) => {
    const safeBoxes = Math.max(0, Math.floor(newBoxes));
    const safeLoose = Math.max(0, Math.floor(newLooseLadi));
    const total = safeBoxes * (product.packSize || 1) + safeLoose;
    const decomposed = decomposePieces(total, product.packSize || 1);

    setDraftCounts((prev) => ({
      ...prev,
      [product.id]: {
        ...(prev[product.id] || { itemNote: '' }),
        boxes: decomposed.cartons,
        looseLadi: decomposed.loosePieces,
        totalPieces: total,
        verifiedMatch: total === product.totalPieces,
      },
    }));
  };

  const updatePhysicalTotalLadi = (product: Product, newTotalPieces: number) => {
    const safeTotal = Math.max(0, Math.floor(newTotalPieces));
    const decomposed = decomposePieces(safeTotal, product.packSize || 1);

    setDraftCounts((prev) => ({
      ...prev,
      [product.id]: {
        ...(prev[product.id] || { itemNote: '' }),
        boxes: decomposed.cartons,
        looseLadi: decomposed.loosePieces,
        totalPieces: safeTotal,
        verifiedMatch: safeTotal === product.totalPieces,
      },
    }));
  };

  const updateItemNote = (productId: string, note: string) => {
    setDraftCounts((prev) => {
      const current = prev[productId];
      if (!current) return prev;
      return {
        ...prev,
        [productId]: {
          ...current,
          itemNote: note,
        },
      };
    });
  };

  const resetProductCount = (product: Product) => {
    const { cartons, loosePieces } = decomposePieces(product.totalPieces, product.packSize);
    setDraftCounts((prev) => ({
      ...prev,
      [product.id]: {
        boxes: cartons,
        looseLadi: loosePieces,
        totalPieces: product.totalPieces,
        verifiedMatch: false,
        itemNote: '',
      },
    }));
  };

  const toggleVerifiedExactMatch = (product: Product) => {
    const { cartons, loosePieces } = decomposePieces(product.totalPieces, product.packSize);
    setDraftCounts((prev) => {
      const curr = prev[product.id];
      const nextVerified = !(curr?.verifiedMatch && curr?.totalPieces === product.totalPieces);
      return {
        ...prev,
        [product.id]: {
          boxes: cartons,
          looseLadi: loosePieces,
          totalPieces: product.totalPieces,
          verifiedMatch: nextVerified,
          itemNote: curr?.itemNote || '',
        },
      };
    });
  };

  // Compute all changed products (where physical count != system stock)
  const changedItemsSummary = useMemo(() => {
    const changedList: {
      product: Product;
      draft: DraftCountState;
      deltaPieces: number;
      valueDelta: number;
    }[] = [];

    let totalPositiveLadi = 0;
    let totalNegativeLadi = 0;
    let netValueDelta = 0;
    let verifiedCount = 0;

    scopedProducts.forEach((p) => {
      const draft = draftCounts[p.id];
      if (!draft) return;
      const delta = draft.totalPieces - p.totalPieces;
      if (draft.verifiedMatch && delta === 0) {
        verifiedCount += 1;
      }
      if (delta !== 0) {
        const costPerPiece = (p.purchaseRateCarton || p.salePriceCarton) / (p.packSize || 1);
        const valDelta = delta * costPerPiece;
        if (delta > 0) totalPositiveLadi += delta;
        if (delta < 0) totalNegativeLadi += Math.abs(delta);
        netValueDelta += valDelta;
        changedList.push({
          product: p,
          draft,
          deltaPieces: delta,
          valueDelta: valDelta,
        });
      }
    });

    return {
      changedList,
      totalPositiveLadi,
      totalNegativeLadi,
      netValueDelta,
      verifiedCount,
    };
  }, [scopedProducts, draftCounts]);

  const filteredProducts = useMemo(() => {
    let list = [...scopedProducts];

    if (selectedCategory !== 'all') {
      list = list.filter((p) => p.category === selectedCategory);
    }

    if (searchQuery.trim()) {
      list = list.filter((p) =>
        matchesSpaceInsensitive(searchQuery, p.name, p.hindiName, p.category, p.barcode)
      );
    }

    if (auditFilter === 'changed') {
      list = list.filter((p) => {
        const draft = draftCounts[p.id];
        return draft && draft.totalPieces !== p.totalPieces;
      });
    } else if (auditFilter === 'verified') {
      list = list.filter((p) => {
        const draft = draftCounts[p.id];
        return draft && (draft.verifiedMatch || draft.totalPieces !== p.totalPieces);
      });
    }

    return list;
  }, [scopedProducts, selectedCategory, searchQuery, auditFilter, draftCounts]);

  // Past adjustment movements for the History tab
  const adjustmentMovements = useMemo(() => {
    return movements.filter((m) => m.type === 'adjustment').slice(0, 60);
  }, [movements]);

  if (!isOpen) return null;

  const handleSaveAudit = () => {
    if (changedItemsSummary.changedList.length === 0) {
      onClose();
      return;
    }

    const adjustmentsPayload: StockAuditAdjustmentItem[] = changedItemsSummary.changedList.map(
      (item) => ({
        productId: item.product.id,
        physicalTotalPieces: item.draft.totalPieces,
        note: item.draft.itemNote.trim() || undefined,
      })
    );

    onCommitAudit(adjustmentsPayload, globalAuditNote.trim() || undefined);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-700 via-blue-800 to-slate-900 p-4 text-white shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-black tracking-tight">
                    {lang === 'hi' ? 'स्टॉक ऑडिट व भौतिक मिलान' : 'Physical Stock Audit'}
                  </h3>
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[9px] font-black uppercase">
                    Auto-Adjust
                  </span>
                </div>
                <p className="text-[10px] text-blue-100 mt-0.5">
                  {lang === 'hi'
                    ? 'गोदाम का असल माल गिनें • अंतर अपने आप Adjustment में दर्ज होगा'
                    : 'Enter physical count • Differences auto-log as Adjustment movements'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Mode Switcher: Perform Audit vs Audit Adjustment Logs */}
          <div className="grid grid-cols-2 gap-1.5 mt-3 p-1 bg-slate-950/35 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setActiveView('count')}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                activeView === 'count'
                  ? 'bg-white text-indigo-950 shadow-2xs'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>
                {lang === 'hi' ? 'स्टॉक गिनती (Count)' : 'Manual Count'} (
                {changedItemsSummary.changedList.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('history')}
              className={`py-1.5 px-2.5 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                activeView === 'history'
                  ? 'bg-white text-indigo-950 shadow-2xs'
                  : 'text-blue-100 hover:bg-white/10'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>
                {lang === 'hi' ? 'Adjustment हिस्ट्री' : 'Adjustment Logs'} (
                {adjustmentMovements.length})
              </span>
            </button>
          </div>
        </div>

        {activeView === 'count' ? (
          <>
            {/* Search, Filter & Quick Stats Bar */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
              {/* Search Box */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    lang === 'hi'
                      ? 'ऑडिट के लिए आइटम खोजें (बिना स्पेस भी)...'
                      : 'Search product to count (space-insensitive)...'
                  }
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-7 py-1.5 text-xs font-semibold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500"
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

              {/* Filter Tabs: All / Discrepancies / Verified + Categories */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setAuditFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 transition ${
                    auditFilter === 'all'
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {lang === 'hi' ? 'सभी आइटम' : 'All Items'} ({scopedProducts.length})
                </button>

                <button
                  type="button"
                  onClick={() => setAuditFilter('changed')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 transition flex items-center gap-1 ${
                    auditFilter === 'changed'
                      ? 'bg-amber-500 text-slate-950 shadow-2xs'
                      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>
                    {lang === 'hi' ? 'अंतर वाले' : 'Differences'} (
                    {changedItemsSummary.changedList.length})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setAuditFilter('verified')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 transition flex items-center gap-1 ${
                    auditFilter === 'verified'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>
                    {lang === 'hi' ? 'जांचे गए' : 'Counted'} (
                    {changedItemsSummary.verifiedCount + changedItemsSummary.changedList.length})
                  </span>
                </button>

                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setSelectedCategory((prev) => (prev === cat ? 'all' : cat))
                    }
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold shrink-0 transition ${
                      selectedCategory === cat
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Product Audit Cards List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {filteredProducts.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 space-y-2">
                  <Boxes className="w-9 h-9 text-slate-400 mx-auto opacity-60" />
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {lang === 'hi'
                      ? 'इस फ़िल्टर में कोई प्रोडक्ट नहीं मिला।'
                      : 'No products match the current audit filter.'}
                  </p>
                </div>
              ) : (
                filteredProducts.map((product) => {
                  const sysDecomposed = decomposePieces(product.totalPieces, product.packSize);
                  const draft = draftCounts[product.id] || {
                    boxes: sysDecomposed.cartons,
                    looseLadi: sysDecomposed.loosePieces,
                    totalPieces: product.totalPieces,
                    verifiedMatch: false,
                    itemNote: '',
                  };

                  const deltaPieces = draft.totalPieces - product.totalPieces;
                  const hasDifference = deltaPieces !== 0;
                  const isPositive = deltaPieces > 0;
                  const absDeltaDecomposed = decomposePieces(
                    Math.abs(deltaPieces),
                    product.packSize
                  );

                  return (
                    <div
                      key={product.id}
                      className={`rounded-xl border p-3 transition space-y-2.5 ${
                        hasDifference
                          ? isPositive
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/25 border-2 border-emerald-500/70'
                            : 'bg-rose-50/40 dark:bg-rose-950/25 border-2 border-rose-500/70'
                          : draft.verifiedMatch
                          ? 'bg-teal-50/30 dark:bg-teal-950/20 border-teal-400 dark:border-teal-700'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {/* Top Row: Product Name + Pack Size + Quick Match/Reset */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className="text-xs font-black text-slate-900 dark:text-white truncate">
                              {product.name}
                            </h4>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-[9px] font-extrabold">
                              1 Box = {product.packSize} Ladi
                            </span>
                          </div>
                          {product.hindiName && (
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {product.hindiName}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {hasDifference ? (
                            <button
                              type="button"
                              onClick={() => resetProductCount(product)}
                              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-[10px] font-bold flex items-center gap-1 transition"
                              title={lang === 'hi' ? 'सिस्टम स्टॉक पर रीसेट करें' : 'Reset to System Stock'}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{lang === 'hi' ? 'रीसेट' : 'Reset'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleVerifiedExactMatch(product)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-extrabold flex items-center gap-1 transition ${
                                draft.verifiedMatch
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-emerald-50'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>
                                {draft.verifiedMatch
                                  ? lang === 'hi'
                                    ? 'सही है ✓'
                                    : 'Matched ✓'
                                  : lang === 'hi'
                                  ? 'बराबर है'
                                  : 'Verify OK'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* System Stock vs Physical Count Comparison Strip */}
                      <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-900/70 text-[11px]">
                        <div>
                          <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
                            {lang === 'hi' ? 'सिस्टम स्टॉक (App)' : 'System Stock'}
                          </span>
                          <span className="font-black text-slate-800 dark:text-slate-200">
                            {sysDecomposed.cartons} Box + {sysDecomposed.loosePieces} Ladi{' '}
                            <span className="text-[10px] font-semibold text-slate-500">
                              ({product.totalPieces} L)
                            </span>
                          </span>
                        </div>

                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />

                        <div className="text-right">
                          <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400 uppercase block">
                            {lang === 'hi' ? 'भौतिक गिनती (Physical)' : 'Physical Count'}
                          </span>
                          <span className="font-black text-indigo-700 dark:text-indigo-300">
                            {draft.boxes} Box + {draft.looseLadi} Ladi{' '}
                            <span className="text-[10px] font-semibold">
                              ({draft.totalPieces} L)
                            </span>
                          </span>
                        </div>
                      </div>

                      {/* Physical Count Input Controls: Boxes, Loose Ladi, and Total Ladi */}
                      <div className="grid grid-cols-3 gap-2">
                        {/* Physical Boxes */}
                        <div className="bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 rounded-xl p-1.5">
                          <label className="text-[9px] font-extrabold text-slate-500 dark:text-slate-400 block text-center mb-1">
                            {lang === 'hi' ? 'असल बॉक्स (Boxes)' : 'Physical Boxes'}
                          </label>
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updatePhysicalBoxesAndLadi(
                                  product,
                                  Math.max(0, draft.boxes - 1),
                                  draft.looseLadi
                                )
                              }
                              className="w-6 h-6 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-90"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min="0"
                              value={draft.boxes}
                              onChange={(e) =>
                                updatePhysicalBoxesAndLadi(
                                  product,
                                  Math.max(0, parseInt(e.target.value) || 0),
                                  draft.looseLadi
                                )
                              }
                              className="w-full text-center bg-transparent text-xs font-black text-slate-900 dark:text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updatePhysicalBoxesAndLadi(
                                  product,
                                  draft.boxes + 1,
                                  draft.looseLadi
                                )
                              }
                              className="w-6 h-6 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-90"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {/* Physical Loose Ladi */}
                        <div className="bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 rounded-xl p-1.5">
                          <label className="text-[9px] font-extrabold text-slate-500 dark:text-slate-400 block text-center mb-1">
                            {lang === 'hi' ? 'खुली लड़ी (Loose)' : 'Loose Ladi'}
                          </label>
                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updatePhysicalTotalLadi(
                                  product,
                                  Math.max(0, draft.totalPieces - 1)
                                )
                              }
                              className="w-6 h-6 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-90"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min="0"
                              value={draft.looseLadi}
                              onChange={(e) =>
                                updatePhysicalBoxesAndLadi(
                                  product,
                                  draft.boxes,
                                  Math.max(0, parseInt(e.target.value) || 0)
                                )
                              }
                              className="w-full text-center bg-transparent text-xs font-black text-slate-900 dark:text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updatePhysicalTotalLadi(product, draft.totalPieces + 1)
                              }
                              className="w-6 h-6 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-90"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {/* Direct Total Ladi Input */}
                        <div className="bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-xl p-1.5">
                          <label className="text-[9px] font-extrabold text-indigo-700 dark:text-indigo-300 block text-center mb-1">
                            {lang === 'hi' ? 'कुल लड़ी (Total)' : 'Total Ladi'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={draft.totalPieces}
                            onChange={(e) =>
                              updatePhysicalTotalLadi(
                                product,
                                Math.max(0, parseInt(e.target.value) || 0)
                              )
                            }
                            className="w-full text-center bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 rounded-lg py-1 text-xs font-black text-indigo-800 dark:text-indigo-200 focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      {/* Discrepancy / Adjustment Preview Banner & Reason Input */}
                      {hasDifference && (
                        <div
                          className={`p-2 rounded-xl border space-y-1.5 animate-in fade-in ${
                            isPositive
                              ? 'bg-emerald-100/70 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                              : 'bg-rose-100/70 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-200'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-black">
                            <span>
                              {isPositive
                                ? lang === 'hi'
                                  ? '📈 स्टॉक ज़्यादा मिला (Excess Adjustment):'
                                  : '📈 Excess Stock Found (Adjustment):'
                                : lang === 'hi'
                                ? '📉 स्टॉक कम मिला (Shortage Adjustment):'
                                : '📉 Stock Shortage (Adjustment):'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-xs font-black ${
                                isPositive
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-rose-600 text-white'
                              }`}
                            >
                              {isPositive ? '+' : '-'}
                              {absDeltaDecomposed.cartons > 0
                                ? `${absDeltaDecomposed.cartons} Box `
                                : ''}
                              {absDeltaDecomposed.loosePieces > 0 || absDeltaDecomposed.cartons === 0
                                ? `${absDeltaDecomposed.loosePieces} Ladi`
                                : ''}{' '}
                              ({isPositive ? `+${deltaPieces}` : deltaPieces} L)
                            </span>
                          </div>

                          <input
                            type="text"
                            value={draft.itemNote}
                            onChange={(e) => updateItemNote(product.id, e.target.value)}
                            placeholder={
                              lang === 'hi'
                                ? 'अंतर का कारण लिखें (जैसे: डैमेज, गिनती सुधार)...'
                                : 'Optional reason (e.g. Damaged, Unrecorded sale, Count fix)...'
                            }
                            className="w-full bg-white/90 dark:bg-slate-900/90 border border-slate-300/80 dark:border-slate-700 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer: Global Note + Summary + Commit Audit Button */}
            <div className="p-3 bg-slate-50 dark:bg-slate-800/95 border-t border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
              {changedItemsSummary.changedList.length > 0 && (
                <div className="space-y-2">
                  {/* Global Audit Note */}
                  <div className="relative">
                    <FileText className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                    <input
                      type="text"
                      value={globalAuditNote}
                      onChange={(e) => setGlobalAuditNote(e.target.value)}
                      placeholder={
                        lang === 'hi'
                          ? 'ऑडिट नोट (जैसे: साप्ताहिक गोदाम मिलान)...'
                          : 'Audit Reference Note (e.g. Weekly Godown Physical Count)...'
                      }
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  {/* Summary Pills */}
                  <div className="flex items-center justify-between text-[11px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-xl px-3 py-2">
                    <span className="font-extrabold text-indigo-950 dark:text-indigo-200">
                      {changedItemsSummary.changedList.length}{' '}
                      {lang === 'hi' ? 'आइटम में अंतर' : 'Items to Adjust'}
                    </span>
                    <div className="flex items-center gap-2 font-black">
                      {changedItemsSummary.totalPositiveLadi > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          +{changedItemsSummary.totalPositiveLadi} Ladi
                        </span>
                      )}
                      {changedItemsSummary.totalNegativeLadi > 0 && (
                        <span className="text-rose-600 dark:text-rose-400">
                          -{changedItemsSummary.totalNegativeLadi} Ladi
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition"
                >
                  {lang === 'hi' ? 'बंद करें' : 'Cancel'}
                </button>

                <button
                  type="button"
                  disabled={changedItemsSummary.changedList.length === 0}
                  onClick={handleSaveAudit}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white font-black text-xs shadow-md active:scale-98 transition flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {changedItemsSummary.changedList.length > 0
                      ? lang === 'hi'
                        ? `ऑडिट सेव करें (${changedItemsSummary.changedList.length} Adjustment दर्ज करें)`
                        : `Save Audit & Log ${changedItemsSummary.changedList.length} Adjustment(s)`
                      : lang === 'hi'
                      ? 'कोई अंतर नहीं (गिनती बदलें)'
                      : 'No Differences to Adjust'}
                  </span>
                </button>
              </div>
            </div>
          </>
        ) : (
          /* HISTORY VIEW: Past Stock Audit & Adjustment Movements */
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                {lang === 'hi'
                  ? 'स्टॉक मिलान व Adjustment रिकॉर्ड्स'
                  : 'Stock Audit & Adjustment Movements'}
              </span>
              <span className="text-[10px] font-bold text-slate-400">
                {adjustmentMovements.length} {lang === 'hi' ? 'एंट्री' : 'Entries'}
              </span>
            </div>

            {adjustmentMovements.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 space-y-2">
                <History className="w-8 h-8 text-slate-400 mx-auto opacity-50" />
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {lang === 'hi'
                    ? 'अभी तक कोई स्टॉक ऑडिट Adjustment दर्ज नहीं हुआ है।'
                    : 'No stock adjustment movements logged yet.'}
                </p>
              </div>
            ) : (
              adjustmentMovements.map((mov) => {
                const isPos = mov.totalPiecesDelta > 0;
                return (
                  <div
                    key={mov.id}
                    className="p-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl flex items-start justify-between gap-2.5 shadow-2xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-black text-xs text-slate-900 dark:text-white truncate">
                          {mov.productName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                            isPos
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                              : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          Adjustment
                        </span>
                        {mov.referenceId && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold">
                            {mov.referenceId}
                          </span>
                        )}
                      </div>

                      {mov.notes && (
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-1 break-words">
                          {mov.notes}
                        </p>
                      )}

                      <span className="text-[10px] text-slate-400 block mt-1">
                        {new Date(mov.timestamp).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}{' '}
                        •{' '}
                        {new Date(mov.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="text-right shrink-0">
                      <span
                        className={`text-xs font-black block ${
                          isPos
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {isPos ? '+' : '-'}
                        {mov.cartonQty > 0 ? `${mov.cartonQty} Box ` : ''}
                        {mov.pieceQty > 0 || mov.cartonQty === 0 ? `${mov.pieceQty} Ladi` : ''}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                        ({isPos ? `+${mov.totalPiecesDelta}` : mov.totalPiecesDelta} L)
                      </span>
                      <span className="text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400 block mt-0.5">
                        Bal: {mov.remainingTotalPieces} Ladi
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
