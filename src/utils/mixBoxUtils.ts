import { Bill, BillItem, MixBoxGroup } from '../types';

export interface InvoiceDisplayRow {
  id: string;
  isMixBox: boolean;
  title: string; // e.g. "1 Box Namkeen Mix (Aloo Bhujia 5, Sev 5, Moong Dal 5, Mixture 5)" or "Chana Jor"
  shortTitle: string; // e.g. "1 Box Namkeen Mix" or "Chana Jor"
  bracketBreakdown?: string; // e.g. "Aloo Bhujia 5, Sev 5, Moong Dal 5, Mixture 5"
  packSizeText: string; // e.g. "1 Box = 20 Ladi" or "-"
  qtyText: string; // e.g. "1 Box (20 Ladi) + 1 Free" or "5 Ladi"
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

    rows.push({
      id: box.id,
      isMixBox: true,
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

  // 2. Add Remaining Unpacked Items
  const packedMap = getPackedLadiByProductMap(validMixBoxes);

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
    let remAmount = 0;

    if (packedForThis === 0) {
      remCartonQty = item.cartonQty;
      remPieceQty = item.pieceQty;
      remAmount = item.totalAmount;
    } else {
      // Some ladi of this item were packed into a Mix Box; bill the remaining ladi
      if (item.cartonQty > 0 && remainingBilledLadi >= item.packSize) {
        remCartonQty = Math.floor(remainingBilledLadi / item.packSize);
        remPieceQty = remainingBilledLadi % item.packSize;
        remAmount =
          remCartonQty * item.cartonPrice + remPieceQty * item.piecePrice;
      } else {
        remCartonQty = 0;
        remPieceQty = remainingBilledLadi;
        remAmount = remainingBilledLadi * item.piecePrice;
      }
    }

    let qtyText = '';
    if (remCartonQty > 0 && remPieceQty > 0) {
      qtyText = `${remCartonQty} Box + ${remPieceQty} Ladi`;
    } else if (remCartonQty > 0) {
      qtyText = `${remCartonQty} Box`;
    } else {
      qtyText = `${remPieceQty} Ladi`;
    }
    if (freeLadi > 0) {
      qtyText += ` + ${freeLadi} Free`;
    }

    rows.push({
      id: item.productId,
      isMixBox: false,
      title: item.productName,
      shortTitle: item.productName,
      packSizeText: remCartonQty > 0 ? `1 Box = ${item.packSize} Ladi` : '-',
      qtyText,
      cartonQty: remCartonQty,
      pieceQty: remPieceQty,
      freePieceQty: freeLadi,
      totalPhysicalLadi: remainingBilledLadi + freeLadi,
      amount: Math.round(remAmount),
    });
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
