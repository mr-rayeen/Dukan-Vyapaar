import { Bill, BillItem, MixBoxGroup } from '../types';

export interface InvoiceDisplayRow {
  id: string;
  isMixBox: boolean;
  isSameRateGroup?: boolean;
  unitRate?: number;
  col1LadiText: string; // Shown in Column 1 of PDF table instead of line number (e.g. "10", "3", "1", "20")
  pdfDescription: string; // Shown in Column 2 of PDF table without duplicating Col 1 total prefix
  title: string; // e.g. "3 - 1-Aloo Bhujia, 2-Moong Dal" or "1 Box Namkeen Mix (...)"
  shortTitle: string;
  bracketBreakdown?: string;
  packSizeText: string; // e.g. "Rs. 48/Ladi" or "1 Box = 20 Ladi"
  qtyText: string; // e.g. "3 Ladi" or "1 Box (20 Ladi) + 1 Free"
  cartonQty: number;
  pieceQty: number;
  freePieceQty: number;
  totalPhysicalLadi: number;
  amount: number;
}

/**
 * Compute map of productId -> total ladi packed across all MixBoxGroups
 */
export function getPackedLadiByProductMap(mixBoxes?: MixBoxGroup[]): Map<string, number> {
  const map = new Map<string, number>();
  if (!mixBoxes || mixBoxes.length === 0) return map;
  mixBoxes.forEach((box) => {
    box.items.forEach((comp) => {
      if (comp.pieceQty > 0) {
        map.set(comp.productId, (map.get(comp.productId) || 0) + comp.pieceQty);
      }
    });
  });
  return map;
}

/**
 * Synchronize mixBoxes when cart items change (removes/clamps packed quantities if cart item was reduced or deleted)
 */
export function sanitizeMixBoxesForCart(
  cart: BillItem[],
  mixBoxes: MixBoxGroup[]
): MixBoxGroup[] {
  if (!mixBoxes || mixBoxes.length === 0) return [];
  const availableMap = new Map<string, { remaining: number; piecePrice: number; name: string }>();
  cart.forEach((item) => {
    const totalBilledLadi = item.cartonQty * item.packSize + item.pieceQty;
    availableMap.set(item.productId, {
      remaining: totalBilledLadi,
      piecePrice: item.piecePrice,
      name: item.productName,
    });
  });

  const nextBoxes: MixBoxGroup[] = [];

  for (const box of mixBoxes) {
    const nextComponents = [];
    let newTotalPacked = 0;
    let newCalcAmount = 0;

    for (const comp of box.items) {
      const avail = availableMap.get(comp.productId);
      if (!avail || avail.remaining <= 0) continue;
      const clampedQty = Math.min(comp.pieceQty, avail.remaining);
      if (clampedQty <= 0) continue;

      avail.remaining -= clampedQty;
      newTotalPacked += clampedQty;
      newCalcAmount += clampedQty * avail.piecePrice;

      nextComponents.push({
        productId: comp.productId,
        productName: avail.name,
        pieceQty: clampedQty,
        originalPiecePrice: avail.piecePrice,
      });
    }

    if (nextComponents.length > 0 && newTotalPacked > 0) {
      // If customBoxAmount was equal to old calculatedAmount, update it; otherwise preserve user's custom box rate
      const hadCustomOverride = Math.abs(box.customBoxAmount - box.calculatedAmount) > 0.01;
      nextBoxes.push({
        ...box,
        totalPackedLadi: newTotalPacked,
        calculatedAmount: Math.round(newCalcAmount),
        customBoxAmount: hadCustomOverride
          ? box.customBoxAmount
          : Math.round(newCalcAmount),
        items: nextComponents,
      });
    }
  }

  return nextBoxes;
}

/**
 * Build unified invoice display rows from cart items + mixBoxes.
 * - Packed Mix Boxes appear first as single consolidated rows with bracketed item breakdown & custom box rate.
 * - Remaining unpacked ladi of any item appear as separate rows with their remaining quantity and amount.
 */
export function buildInvoiceDisplayRows(
  items: BillItem[],
  mixBoxes?: MixBoxGroup[]
): InvoiceDisplayRow[] {
  const rows: InvoiceDisplayRow[] = [];
  const validMixBoxes = (mixBoxes || []).filter(
    (b) => b.totalPackedLadi > 0 && b.items && b.items.length > 0
  );

  // 1. Add Mix Box Rows
  validMixBoxes.forEach((box) => {
    const breakdown = box.items
      .filter((c) => c.pieceQty > 0)
      .map((c) => `${c.productName} ${c.pieceQty}`)
      .join(', ');

    const cleanBoxName = box.boxName.trim();
    const prefixHasBox = /^\d+\s*box/i.test(cleanBoxName);
    const shortTitle = prefixHasBox
      ? cleanBoxName
      : `${box.boxQty || 1} Box ${cleanBoxName}`;
    const fullTitle = breakdown ? `${shortTitle} (${breakdown})` : shortTitle;

    const freeQty = box.freeLadiQty || 0;
    const freePouch = box.freePouchQty || 0;
    const boxCount = Math.max(1, box.boxQty || 1);
    const perBoxLadi =
      boxCount > 1
        ? Math.round(box.totalPackedLadi / boxCount)
        : box.totalPackedLadi;

    const packSizeText = `1 Box = ${perBoxLadi} Ladi`;
    let qtyText = `${boxCount} Box (${box.totalPackedLadi} Ladi)`;
    if (freeQty > 0) {
      qtyText += ` + ${freeQty} Free`;
    }
    if (freePouch > 0) {
      qtyText += ` + ${freePouch} Pouch Free`;
    }

    rows.push({
      id: box.id,
      isMixBox: true,
      col1LadiText: `${box.totalPackedLadi}`,
      pdfDescription: fullTitle,
      title: fullTitle,
      shortTitle,
      bracketBreakdown: breakdown,
      packSizeText,
      qtyText,
      cartonQty: boxCount,
      pieceQty: 0,
      freePieceQty: freeQty,
      totalPhysicalLadi: box.totalPackedLadi + freeQty,
      amount: Math.round(box.customBoxAmount),
    });
  });

  // 2. Add Remaining Unpacked Items (Full Boxes individually, and Loose Ladi grouped by same Ladi rate!)
  const packedMap = getPackedLadiByProductMap(validMixBoxes);

  interface LooseLadiCandidate {
    productId: string;
    productName: string;
    pieceQty: number;
    freeLadi: number;
    piecePrice: number;
    amount: number;
  }

  const looseByRateMap = new Map<string, LooseLadiCandidate[]>();
  const rateInsertionOrder: string[] = [];

  items.forEach((item) => {
    const totalBilledLadi = item.cartonQty * item.packSize + item.pieceQty;
    const packedForThis = packedMap.get(item.productId) || 0;
    const remainingBilledLadi = Math.max(0, totalBilledLadi - packedForThis);
    const freeLadi = item.freePieceQty || 0;

    if (remainingBilledLadi <= 0 && freeLadi <= 0) {
      return; // 100% packed inside a Mix Box
    }

    let remCartonQty = 0;
    let remPieceQty = 0;

    if (packedForThis === 0) {
      remCartonQty = item.cartonQty;
      remPieceQty = item.pieceQty;
    } else {
      // Some ladi of this item were packed into a Mix Box; bill the remaining ladi
      if (item.cartonQty > 0 && remainingBilledLadi >= item.packSize) {
        remCartonQty = Math.floor(remainingBilledLadi / item.packSize);
        remPieceQty = remainingBilledLadi % item.packSize;
      } else {
        remCartonQty = 0;
        remPieceQty = remainingBilledLadi;
      }
    }

    // 2a. If there are full cartons/boxes remaining, emit a Box row for those cartons
    if (remCartonQty > 0) {
      const boxFree = remPieceQty === 0 ? freeLadi : 0;
      const boxBilledLadi = remCartonQty * item.packSize;
      const boxPhysicalLadi = boxBilledLadi + boxFree;
      const boxAmount = Math.round(remCartonQty * item.cartonPrice);
      let boxQtyText = `${remCartonQty} Box`;
      if (boxFree > 0) {
        boxQtyText += ` + ${boxFree} Free`;
      }

      rows.push({
        id: `${item.productId}-box`,
        isMixBox: false,
        col1LadiText: `${boxBilledLadi}`,
        pdfDescription: item.productName,
        title: item.productName,
        shortTitle: item.productName,
        packSizeText: `1 Box = ${item.packSize} Ladi`,
        qtyText: boxQtyText,
        cartonQty: remCartonQty,
        pieceQty: 0,
        freePieceQty: boxFree,
        totalPhysicalLadi: boxPhysicalLadi,
        amount: boxAmount,
      });
    }

    // 2b. If there are loose Ladi remaining, collect them by their per-Ladi rate (piecePrice)
    const looseFree = remCartonQty === 0 ? freeLadi : 0;
    if (remPieceQty > 0 || looseFree > 0) {
      const normalizedRate = Math.round((item.piecePrice || 0) * 100) / 100;
      const rateKey = normalizedRate.toFixed(2);
      if (!looseByRateMap.has(rateKey)) {
        looseByRateMap.set(rateKey, []);
        rateInsertionOrder.push(rateKey);
      }
      looseByRateMap.get(rateKey)!.push({
        productId: item.productId,
        productName: item.productName,
        pieceQty: remPieceQty,
        freeLadi: looseFree,
        piecePrice: normalizedRate,
        amount: remPieceQty * normalizedRate,
      });
    }
  });

  // 2c. Emit loose Ladi rows: if 2+ items share the same Ladi rate, combine them on 1 line
  rateInsertionOrder.forEach((rateKey) => {
    const group = looseByRateMap.get(rateKey) || [];
    if (group.length === 0) return;

    const unitRate = group[0].piecePrice;
    const rateLabel = Number.isInteger(unitRate) ? `${unitRate}` : unitRate.toFixed(2);

    if (group.length === 1) {
      const single = group[0];
      let qtyText = `${single.pieceQty} Ladi`;
      if (single.freeLadi > 0) {
        qtyText += ` + ${single.freeLadi} Free`;
      }

      rows.push({
        id: single.productId,
        isMixBox: false,
        unitRate,
        col1LadiText: `${single.pieceQty}`,
        pdfDescription: single.productName,
        title: single.productName,
        shortTitle: single.productName,
        packSizeText: `Rs. ${rateLabel}/Ladi`,
        qtyText,
        cartonQty: 0,
        pieceQty: single.pieceQty,
        freePieceQty: single.freeLadi,
        totalPhysicalLadi: single.pieceQty + single.freeLadi,
        amount: Math.round(single.amount),
      });
    } else {
      // 2 or more items have the exact same per-Ladi rate -> merge into a single line!
      // Col 1 holds totalGroupLadi (e.g. "10" or "3"), Col 2 holds "1-Aloo Bhujia, 2-Moong Dal"
      const totalGroupLadi = group.reduce((acc, g) => acc + g.pieceQty, 0);
      const totalGroupFree = group.reduce((acc, g) => acc + g.freeLadi, 0);
      const totalGroupAmount = Math.round(group.reduce((acc, g) => acc + g.amount, 0));
      const itemsBreakdown = group
        .map((g) => `${g.pieceQty}-${g.productName}`)
        .join(', ');
      const combinedTitle = `${totalGroupLadi} - ${itemsBreakdown}`;

      let qtyText = `${totalGroupLadi} Ladi`;
      if (totalGroupFree > 0) {
        qtyText += ` + ${totalGroupFree} Free`;
      }

      rows.push({
        id: `rate-group-${rateKey}`,
        isMixBox: false,
        isSameRateGroup: true,
        unitRate,
        col1LadiText: `${totalGroupLadi}`,
        pdfDescription: itemsBreakdown,
        title: combinedTitle,
        shortTitle: combinedTitle,
        bracketBreakdown: itemsBreakdown,
        packSizeText: `Rs. ${rateLabel}/Ladi`,
        qtyText,
        cartonQty: 0,
        pieceQty: totalGroupLadi,
        freePieceQty: totalGroupFree,
        totalPhysicalLadi: totalGroupLadi + totalGroupFree,
        amount: totalGroupAmount,
      });
    }
  });

  return rows;
}

/**
 * Compute total subtotal considering Mix Boxes custom rates + remaining loose items
 */
export function calculateSubtotalWithMixBoxes(
  items: BillItem[],
  mixBoxes?: MixBoxGroup[]
): number {
  if (!mixBoxes || mixBoxes.length === 0) {
    return items.reduce((acc, item) => acc + item.totalAmount, 0);
  }
  const rows = buildInvoiceDisplayRows(items, mixBoxes);
  return rows.reduce((acc, row) => acc + row.amount, 0);
}

/**
 * Convenience wrapper for a saved Bill object
 */
export function getBillInvoiceDisplayRows(bill: Bill): InvoiceDisplayRow[] {
  return buildInvoiceDisplayRows(bill.items, bill.mixBoxes);
}
