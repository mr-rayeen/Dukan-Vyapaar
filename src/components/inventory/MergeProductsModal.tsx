import React, { useState, useEffect, useMemo } from 'react';
import { Product } from '../../types';
import { decomposePieces } from '../../utils/stockLogic';
import {
  GitMerge,
  X,
  Check,
  Sparkles,
  Edit3,
  Boxes,
  ArrowRight,
  CheckCircle2,
  MousePointerClick,
} from 'lucide-react';

export interface MergeGroupPayload {
  sourceProductIds: string[];
  targetProductId: string;
  finalName: string;
  finalHindiName?: string;
  finalCategory?: string;
  finalPackSize: number;
  finalSalePriceCarton: number;
  finalSalePricePiece: number;
  finalPurchaseRateCarton: number;
}

export interface DuplicateProductGroup {
  normalizedKey: string;
  items: Product[];
}

/**
 * Normalize product name by removing all spaces and converting to lowercase
 * e.g. "Balaji  Sev", "balaji sev", "BALAJISEV" -> "balajisev"
 */
export function normalizeProductNameForMerge(name: string): string {
  return (name || '').replace(/\s+/g, '').toLowerCase();
}

/**
 * Find all groups of 2+ products that share the same space-removed lowercase name
 */
export function findAutoDuplicateGroups(products: Product[]): DuplicateProductGroup[] {
  const map = new Map<string, Product[]>();
  products.forEach((p) => {
    const key = normalizeProductNameForMerge(p.name);
    if (!key) return;
    const list = map.get(key) || [];
    list.push(p);
    map.set(key, list);
  });

  const groups: DuplicateProductGroup[] = [];
  map.forEach((items, normalizedKey) => {
    if (items.length >= 2) {
      groups.push({ normalizedKey, items });
    }
  });
  return groups;
}

interface MergeProductsModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'manual' | 'auto_duplicates';
  selectedProducts: Product[];
  duplicateGroups: DuplicateProductGroup[];
  onConfirmMergeGroups: (groups: MergeGroupPayload[]) => void;
  onStartManualSelectMode?: () => void;
  lang: 'hi' | 'en';
}

export const MergeProductsModal: React.FC<MergeProductsModalProps> = ({
  isOpen,
  onClose,
  mode,
  selectedProducts,
  duplicateGroups,
  onConfirmMergeGroups,
  onStartManualSelectMode,
  lang,
}) => {
  // Manual Merge State (when 2+ items are selected by user)
  const [manualFinalName, setManualFinalName] = useState<string>('');
  const [manualPrimaryId, setManualPrimaryId] = useState<string>('');
  const [manualPackSize, setManualPackSize] = useState<number>(12);
  const [manualSaleCarton, setManualSaleCarton] = useState<number>(0);
  const [manualSalePiece, setManualSalePiece] = useState<number>(0);

  // Auto-Duplicate Groups Review State: map from normalizedKey -> { finalName, primaryId }
  const [groupReviews, setGroupReviews] = useState<
    Record<string, { finalName: string; primaryId: string; included: boolean }>
  >({});

  // Initialize manual merge state when selectedProducts change
  useEffect(() => {
    if (selectedProducts.length > 0) {
      const primary = selectedProducts[0];
      setManualPrimaryId(primary.id);
      setManualFinalName(primary.name.trim().replace(/\s+/g, ' '));
      setManualPackSize(primary.packSize || 12);
      setManualSaleCarton(primary.salePriceCarton || 0);
      setManualSalePiece(primary.salePricePiece || 0);
    }
  }, [selectedProducts, isOpen]);

  // Initialize auto-duplicate group reviews
  useEffect(() => {
    if (duplicateGroups.length > 0) {
      const next: Record<string, { finalName: string; primaryId: string; included: boolean }> = {};
      duplicateGroups.forEach((grp) => {
        // Pick the item with cleanest title-case/trimmed name or highest stock as default
        const sorted = [...grp.items].sort((a, b) => b.totalPieces - a.totalPieces);
        const primary = sorted[0] || grp.items[0];
        const cleanDefaultName = primary.name.trim().replace(/\s+/g, ' ');
        next[grp.normalizedKey] = {
          finalName: cleanDefaultName,
          primaryId: primary.id,
          included: true,
        };
      });
      setGroupReviews(next);
    }
  }, [duplicateGroups, isOpen]);

  const manualCombinedTotalLadi = useMemo(() => {
    return selectedProducts.reduce((sum, p) => sum + (p.totalPieces || 0), 0);
  }, [selectedProducts]);

  if (!isOpen) return null;

  const handleSelectManualPrimary = (prod: Product) => {
    setManualPrimaryId(prod.id);
    setManualFinalName(prod.name.trim().replace(/\s+/g, ' '));
    setManualPackSize(prod.packSize || 12);
    setManualSaleCarton(prod.salePriceCarton || 0);
    setManualSalePiece(prod.salePricePiece || 0);
  };

  const handleConfirmManualMerge = () => {
    if (selectedProducts.length < 2) return;
    const primary =
      selectedProducts.find((p) => p.id === manualPrimaryId) || selectedProducts[0];
    const cleanName = manualFinalName.trim() || primary.name.trim();

    const payload: MergeGroupPayload = {
      sourceProductIds: selectedProducts.map((p) => p.id),
      targetProductId: primary.id,
      finalName: cleanName,
      finalHindiName:
        primary.hindiName ||
        selectedProducts.find((p) => p.hindiName)?.hindiName,
      finalCategory:
        primary.category ||
        selectedProducts.find((p) => p.category)?.category,
      finalPackSize: Math.max(1, Number(manualPackSize) || primary.packSize || 12),
      finalSalePriceCarton: Math.max(0, Number(manualSaleCarton) || 0),
      finalSalePricePiece: Math.max(0, Number(manualSalePiece) || 0),
      finalPurchaseRateCarton: primary.purchaseRateCarton || 0,
    };

    onConfirmMergeGroups([payload]);
    onClose();
  };

  const handleMergeSingleAutoGroup = (grp: DuplicateProductGroup) => {
    const rev = groupReviews[grp.normalizedKey];
    const primary =
      grp.items.find((p) => p.id === rev?.primaryId) || grp.items[0];
    const cleanName = (rev?.finalName || primary.name).trim();

    const payload: MergeGroupPayload = {
      sourceProductIds: grp.items.map((p) => p.id),
      targetProductId: primary.id,
      finalName: cleanName,
      finalHindiName:
        primary.hindiName || grp.items.find((p) => p.hindiName)?.hindiName,
      finalCategory:
        primary.category || grp.items.find((p) => p.category)?.category,
      finalPackSize: primary.packSize || 12,
      finalSalePriceCarton: primary.salePriceCarton || 0,
      finalSalePricePiece: primary.salePricePiece || 0,
      finalPurchaseRateCarton: primary.purchaseRateCarton || 0,
    };

    onConfirmMergeGroups([payload]);
    if (duplicateGroups.length <= 1) {
      onClose();
    }
  };

  const handleMergeAllAutoGroups = () => {
    const payloads: MergeGroupPayload[] = [];
    duplicateGroups.forEach((grp) => {
      const rev = groupReviews[grp.normalizedKey];
      if (rev && !rev.included) return;
      const primary =
        grp.items.find((p) => p.id === rev?.primaryId) || grp.items[0];
      const cleanName = (rev?.finalName || primary.name).trim();

      payloads.push({
        sourceProductIds: grp.items.map((p) => p.id),
        targetProductId: primary.id,
        finalName: cleanName,
        finalHindiName:
          primary.hindiName || grp.items.find((p) => p.hindiName)?.hindiName,
        finalCategory:
          primary.category || grp.items.find((p) => p.category)?.category,
        finalPackSize: primary.packSize || 12,
        finalSalePriceCarton: primary.salePriceCarton || 0,
        finalSalePricePiece: primary.salePricePiece || 0,
        finalPurchaseRateCarton: primary.purchaseRateCarton || 0,
      });
    });

    if (payloads.length === 0) return;
    onConfirmMergeGroups(payloads);
    onClose();
  };

  const includedAutoGroupsCount = duplicateGroups.filter(
    (g) => groupReviews[g.normalizedKey]?.included !== false
  ).length;

  const { cartons: manualMergedBoxes, loosePieces: manualMergedLoose } = decomposePieces(
    manualCombinedTotalLadi,
    Math.max(1, manualPackSize || 12)
  );

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-indigo-200 dark:border-indigo-800 overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Modal Header */}
        <div className="p-4 bg-gradient-to-r from-indigo-600 to-violet-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <GitMerge className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black truncate">
                {mode === 'manual'
                  ? lang === 'hi'
                    ? `${selectedProducts.length} स्टॉक आइटम मर्ज करें (Merge Stocks)`
                    : `Merge ${selectedProducts.length} Selected Stocks`
                  : lang === 'hi'
                  ? 'डुप्लीकेट आइटम रिव्यू व मर्ज (Auto-Merge)'
                  : 'Review & Merge Duplicate Items'}
              </h3>
              <p className="text-[10px] text-indigo-100 font-semibold truncate">
                {mode === 'manual'
                  ? lang === 'hi'
                    ? 'मर्ज करने से पहले फाइनल नाम चेक करें या बदलें'
                    : 'Review or change the final product name before merging'
                  : lang === 'hi'
                  ? 'Small/Capital व Extra Space हटाकर मैच किए गए आइटम'
                  : 'Matched by ignoring uppercase/lowercase & extra spaces'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
          {mode === 'manual' ? (
            <>
              {/* Step 1: Final Product Name Review & Edit */}
              <div className="rounded-2xl border-2 border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-950/30 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-black text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                    <Edit3 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      {lang === 'hi'
                        ? '1. फाइनल नाम रिव्यू करें (यही रखें या बदलें):'
                        : '1. Review Final Name (Keep or Change):'}
                    </span>
                  </label>
                </div>

                <input
                  type="text"
                  value={manualFinalName}
                  onChange={(e) => setManualFinalName(e.target.value)}
                  placeholder={lang === 'hi' ? 'आइटम का फाइनल नाम लिखें...' : 'Enter final product name...'}
                  className="w-full bg-white dark:bg-slate-900 border-2 border-indigo-400 dark:border-indigo-600 rounded-xl px-3 py-2 text-sm font-black text-slate-900 dark:text-white focus:outline-none focus:border-indigo-600"
                />

                {/* Quick 1-Tap Name Suggestions from the selected items */}
                <div className="space-y-1">
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                    {lang === 'hi'
                      ? 'मौजूदा नामों में से चुनें (या ऊपर नया नाम टाइप करें):'
                      : 'Or tap an existing name & rate preset:'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedProducts.map((p) => {
                      const isChosenName = manualFinalName.trim() === p.name.trim();
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleSelectManualPrimary(p)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border transition flex items-center gap-1 ${
                            isChosenName
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                          }`}
                        >
                          {isChosenName && <Check className="w-3 h-3" />}
                          <span>{p.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Step 2: Items Being Merged & Combined Stock Preview */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
                <span className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-wide block">
                  {lang === 'hi'
                    ? `2. मर्ज होने वाले आइटम्स (${selectedProducts.length}):`
                    : `2. Items Being Merged (${selectedProducts.length}):`}
                </span>

                <div className="space-y-1.5">
                  {selectedProducts.map((p, idx) => {
                    const { cartons, loosePieces } = decomposePieces(p.totalPieces, p.packSize);
                    return (
                      <div
                        key={p.id}
                        className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-extrabold text-slate-900 dark:text-white truncate">
                            {idx + 1}. "{p.name}"
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            1 Box = {p.packSize}L • ₹{p.salePriceCarton}/Box • ₹{p.salePricePiece}/Ladi
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-black text-emerald-700 dark:text-emerald-400 block">
                            {p.totalPieces} Ladi
                          </span>
                          <span className="text-[10px] text-slate-500">
                            ({cartons}B + {loosePieces}L)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Combined Total Stock Highlight */}
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Boxes className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div>
                      <span className="text-[11px] font-black text-emerald-950 dark:text-emerald-200 block">
                        {lang === 'hi' ? 'मर्ज के बाद कुल स्टॉक:' : 'Combined Stock After Merge:'}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        {manualMergedBoxes} Box + {manualMergedLoose} Ladi
                      </span>
                    </div>
                  </div>
                  <span className="text-sm font-black text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700">
                    {manualCombinedTotalLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                  </span>
                </div>
              </div>

              {/* Step 3: Pack Size & Selling Rates Review */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <span className="text-[11px] font-black text-slate-700 dark:text-slate-300 block">
                  {lang === 'hi'
                    ? '3. पैक साइज व बिक्री रेट (चाहें तो बदलें):'
                    : '3. Pack Size & Sale Rates:'}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                      {lang === 'hi' ? '1 Box में लड़ी' : 'Ladi / Box'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={manualPackSize}
                      onChange={(e) => setManualPackSize(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-black text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                      {lang === 'hi' ? 'Box रेट (₹)' : 'Box Rate (₹)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={manualSaleCarton}
                      onChange={(e) => setManualSaleCarton(Math.max(0, parseFloat(e.target.value) || 0))}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-black text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                      {lang === 'hi' ? 'Ladi रेट (₹)' : 'Ladi Rate (₹)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={manualSalePiece}
                      onChange={(e) => setManualSalePiece(Math.max(0, parseFloat(e.target.value) || 0))}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-black text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* AUTO-DUPLICATES REVIEW MODE */
            <>
              {/* Quick Button to also allow manual hold/click selection of any 2 stocks */}
              {onStartManualSelectMode && (
                <div className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-black text-indigo-950 dark:text-indigo-200">
                      {lang === 'hi'
                        ? 'अलग नाम वाले 2 स्टॉक खुद चुनकर मर्ज करने हैं?'
                        : 'Want to manually select any 2 stocks to merge?'}
                    </div>
                    <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold">
                      {lang === 'hi'
                        ? 'आइटम पर Hold करें या नीचे बटन दबाकर आइटम चुनें'
                        : 'Hold an item or tap here to pick items manually'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onStartManualSelectMode();
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-black shrink-0 flex items-center gap-1 shadow-xs active:scale-95 transition"
                  >
                    <MousePointerClick className="w-3.5 h-3.5" />
                    <span>{lang === 'hi' ? 'खुद चुनें' : 'Select Items'}</span>
                  </button>
                </div>
              )}

              {duplicateGroups.length === 0 ? (
                <div className="py-8 text-center space-y-2.5">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">
                    {lang === 'hi'
                      ? 'कोई डुप्लीकेट नाम वाला आइटम नहीं मिला!'
                      : 'No Auto-Duplicate Items Found!'}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                    {lang === 'hi'
                      ? 'सभी आइटम्स के नाम (Space और Small/Capital मिलाकर) पहले से यूनिक हैं। आप किसी भी आइटम पर Hold करके मैन्युअली 2 स्टॉक मर्ज कर सकते हैं।'
                      : 'All product names (ignoring spaces and case) are already unique. You can still hold any item to manually select and merge 2 stocks.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-xs font-extrabold text-slate-600 dark:text-slate-300 px-0.5">
                    {lang === 'hi'
                      ? `नीचे ${duplicateGroups.length} डुप्लीकेट ग्रुप मिले हैं। मर्ज करने से पहले नाम चेक या एडिट कर लें:`
                      : `Found ${duplicateGroups.length} duplicate groups (matched ignoring spaces & capital/small letters). Review or edit names before merging:`}
                  </div>

                  {duplicateGroups.map((grp, gIdx) => {
                    const rev = groupReviews[grp.normalizedKey] || {
                      finalName: grp.items[0].name.trim(),
                      primaryId: grp.items[0].id,
                      included: true,
                    };
                    const totalGroupLadi = grp.items.reduce(
                      (acc, item) => acc + (item.totalPieces || 0),
                      0
                    );
                    const primaryProd =
                      grp.items.find((p) => p.id === rev.primaryId) || grp.items[0];
                    const { cartons: grpBoxes, loosePieces: grpLoose } = decomposePieces(
                      totalGroupLadi,
                      primaryProd.packSize || 12
                    );

                    return (
                      <div
                        key={grp.normalizedKey}
                        className="rounded-2xl border-2 border-amber-300 dark:border-amber-700/80 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-black">
                            {lang === 'hi'
                              ? `डुप्लीकेट ग्रुप #${gIdx + 1} (${grp.items.length} आइटम)`
                              : `Duplicate Group #${gIdx + 1} (${grp.items.length} Items)`}
                          </span>
                          <span className="text-xs font-black text-emerald-700 dark:text-emerald-400">
                            {lang === 'hi' ? 'कुल मर्ज स्टॉक:' : 'Merged Stock:'} {totalGroupLadi} Ladi ({grpBoxes}B+{grpLoose}L)
                          </span>
                        </div>

                        {/* Matched Duplicate Items List */}
                        <div className="space-y-1">
                          {grp.items.map((item) => (
                            <div
                              key={item.id}
                              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                            >
                              <div className="min-w-0 flex items-center gap-1.5">
                                <span className="font-extrabold text-slate-900 dark:text-white truncate">
                                  "{item.name}"
                                </span>
                                {item.category && (
                                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                                    {item.category}
                                  </span>
                                )}
                              </div>
                              <span className="font-black text-slate-700 dark:text-slate-300 shrink-0">
                                {item.totalPieces} Ladi • ₹{item.salePricePiece}/L
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Review / Edit Final Name for this Group */}
                        <div className="pt-1 space-y-1.5">
                          <label className="text-[11px] font-black text-slate-800 dark:text-slate-200 flex items-center gap-1">
                            <Edit3 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                            <span>
                              {lang === 'hi'
                                ? 'मर्ज के बाद यह नाम रहेगा (चाहें तो बदलें):'
                                : 'Final Name After Merge (Keep or Edit):'}
                            </span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={rev.finalName}
                              onChange={(e) =>
                                setGroupReviews((prev) => ({
                                  ...prev,
                                  [grp.normalizedKey]: {
                                    ...rev,
                                    finalName: e.target.value,
                                  },
                                }))
                              }
                              className="flex-1 bg-white dark:bg-slate-900 border-2 border-indigo-300 dark:border-indigo-700 rounded-xl px-2.5 py-1.5 text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-indigo-600"
                            />
                            <button
                              type="button"
                              onClick={() => handleMergeSingleAutoGroup(grp)}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shrink-0 flex items-center gap-1 shadow-xs active:scale-95 transition"
                            >
                              <GitMerge className="w-3.5 h-3.5" />
                              <span>{lang === 'hi' ? 'मर्ज करें' : 'Merge'}</span>
                            </button>
                          </div>

                          {/* 1-Tap Name Chips from group variations */}
                          <div className="flex items-center gap-1 flex-wrap">
                            {Array.from(new Set(grp.items.map((i) => i.name.trim()))).map(
                              (nameOption) => (
                                <button
                                  key={nameOption}
                                  type="button"
                                  onClick={() =>
                                    setGroupReviews((prev) => ({
                                      ...prev,
                                      [grp.normalizedKey]: {
                                        ...rev,
                                        finalName: nameOption,
                                      },
                                    }))
                                  }
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition ${
                                    rev.finalName.trim() === nameOption
                                      ? 'bg-indigo-600 text-white border-indigo-600'
                                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {nameOption}
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs"
          >
            {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
          </button>

          {mode === 'manual' ? (
            <button
              type="button"
              disabled={selectedProducts.length < 2 || !manualFinalName.trim()}
              onClick={handleConfirmManualMerge}
              className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-300 text-white font-black text-xs shadow-md flex items-center justify-center gap-1.5 active:scale-98 transition"
            >
              <GitMerge className="w-4 h-4" />
              <span>
                {lang === 'hi'
                  ? `"${manualFinalName.trim()}" में मर्ज करें (${manualCombinedTotalLadi} लड़ी)`
                  : `Confirm Merge into "${manualFinalName.trim()}" (${manualCombinedTotalLadi} Ladi)`}
              </span>
            </button>
          ) : (
            duplicateGroups.length > 0 && (
              <button
                type="button"
                disabled={includedAutoGroupsCount === 0}
                onClick={handleMergeAllAutoGroups}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 text-white font-black text-xs shadow-md flex items-center justify-center gap-1.5 active:scale-98 transition"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {lang === 'hi'
                    ? `सभी ${includedAutoGroupsCount} डुप्लीकेट ग्रुप मर्ज करें`
                    : `Merge All ${includedAutoGroupsCount} Reviewed Groups`}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};
