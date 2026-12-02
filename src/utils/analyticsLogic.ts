import { Bill, Expense, Product } from '../types';
import { getPackedLadiByProductMap } from './mixBoxUtils';

export interface BillProfitComponentBreakdown {
  productId: string;
  productName: string;
  ladiQty: number;
  isFreeScheme?: boolean;
  sellPricePerLadi: number;
  buyPricePerLadi: number;
  profitPerLadi: number;
  totalSellAmount: number;
  totalBuyCost: number;
  totalProfit: number;
}

export interface BillProfitLineBreakdown {
  id: string;
  isMixBox: boolean;
  title: string;
  subtitle?: string;
  qtyText: string;
  boxQty: number;
  packedLadiQty: number;
  freeLadiQty: number;
  totalLadiQty: number;
  totalSellAmount: number;
  totalBuyCost: number;
  totalProfit: number;
  sellPricePerLadi: number;
  buyPricePerLadi: number;
  profitPerLadi: number;
  isCustomPrice?: boolean;
  originalAmount?: number;
  components?: BillProfitComponentBreakdown[];
}

export interface BillProfitSummary {
  billId: string;
  billNumber: string;
  customerName: string;
  customerPhone?: string;
  createdAt: string;
  paymentMethod: Bill['paymentMethod'];
  isUdharPaid: boolean;
  isOldPadBill?: boolean;
  totalLadiSold: number;
  totalBoxesSold: number;
  subtotalSaleAmount: number;
  discountAmount: number;
  totalSaleAmount: number;
  totalBuyCost: number;
  totalProfit: number;
  avgSellPricePerLadi: number;
  avgBuyPricePerLadi: number;
  avgProfitPerLadi: number;
  marginPercent: number;
  lines: BillProfitLineBreakdown[];
}

/**
 * Formats a per-ladi price or profit value so that 900/21 displays as "42.85"
 * and 42.85 - 38 displays as "4.85", while whole numbers like 38 display as "38".
 */
export function formatPerLadiAmount(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  const truncated = Math.trunc((abs + 1e-9) * 100) / 100;
  if (Math.abs(truncated - Math.round(truncated)) < 0.001) {
    return `${sign}${Math.round(truncated)}`;
  }
  return `${sign}${truncated.toFixed(2)}`;
}

/**
 * Resolves the true Buy Price per Ladi for a product.
 * Handles both:
 * 1) Products where user entered the Per-Ladi buy price directly (e.g. 38 for a 21-ladi box)
 * 2) Products where user entered the Full-Box buy price (e.g. 798 for a 21-ladi box -> 798/21 = 38)
 */
export function resolveProductBuyPricePerLadi(
  prod: Product | undefined,
  fallbackPackSize: number = 1,
  effectiveSellPricePerLadi?: number
): number {
  if (!prod) return 0;
  const rawBuy = prod.purchaseRateCarton || 0;
  if (rawBuy <= 0) return 0;

  const packSize =
    prod.packSize && prod.packSize > 0
      ? prod.packSize
      : fallbackPackSize && fallbackPackSize > 0
      ? fallbackPackSize
      : 1;

  if (packSize <= 1) return rawBuy;

  const dividedBuy = rawBuy / packSize;

  // If we have an effective sell price per ladi from the bill (e.g. 900 / 21 = 42.85, or 45/ladi):
  if (effectiveSellPricePerLadi && effectiveSellPricePerLadi > 0) {
    const distDirect = Math.abs(effectiveSellPricePerLadi - rawBuy);
    const distDivided = Math.abs(effectiveSellPricePerLadi - dividedBuy);
    // If rawBuy itself is on the per-ladi scale (e.g. 38 vs sell 42.85) and much closer to sellPricePerLadi than rawBuy/packSize (1.81)
    if (rawBuy <= effectiveSellPricePerLadi * 1.6 && distDirect < distDivided) {
      return rawBuy;
    }
  }

  // Also detect per-ladi buy price when dividedBuy would be unrealistically tiny (< ₹5/ladi for a multi-ladi pack)
  if (packSize >= 6 && dividedBuy < 5 && rawBuy >= 8) {
    return rawBuy;
  }

  return dividedBuy;
}

/**
 * Authoritative Bill Profit Breakdown calculator used across Dashboard, Profit Section, and Reports.
 * Always computes profit from the actual custom sale price (whether Mix Box custom price, custom box price, or custom single ladi price)
 * minus the product's per-ladi buy price:
 *   Sell Price / Ladi = Custom Box or Line Sale Price ÷ Total Ladi
 *   Profit / Ladi = Sell Price / Ladi − Buy Price / Ladi
 *   Line Profit = Total Ladi × Profit / Ladi (= Custom Sale Price − Total Buy Cost)
 */
export function calculateBillProfitBreakdown(
  bill: Bill,
  productsOrMap: Product[] | Map<string, Product>
): BillProfitSummary {
  const idMap = new Map<string, Product>();
  const nameMap = new Map<string, Product>();

  if (Array.isArray(productsOrMap)) {
    productsOrMap.forEach((p) => {
      idMap.set(p.id, p);
      nameMap.set(p.name.replace(/\s+/g, '').toLowerCase(), p);
    });
  } else {
    productsOrMap.forEach((p) => {
      idMap.set(p.id, p);
      nameMap.set(p.name.replace(/\s+/g, '').toLowerCase(), p);
    });
  }

  const findProd = (productId?: string, productName?: string): Product | undefined => {
    if (productId && idMap.has(productId)) return idMap.get(productId);
    if (productName) {
      const norm = productName.replace(/\s+/g, '').toLowerCase();
      if (nameMap.has(norm)) return nameMap.get(norm);
    }
    return undefined;
  };

  const lines: BillProfitLineBreakdown[] = [];
  let totalLadiSold = 0;
  let totalBoxesSold = 0;
  let subtotalSaleAmount = 0;
  let totalBuyCost = 0;

  const validMixBoxes = (bill.mixBoxes || []).filter(
    (b) => b.totalPackedLadi > 0 && b.items && b.items.length > 0
  );

  // 1. Process Mix Boxes (Custom Box Price ÷ Ladi in Box)
  validMixBoxes.forEach((box) => {
    const packedLadi = box.totalPackedLadi;
    const freeLadi = box.freeLadiQty || 0;
    const boxCount = Math.max(1, box.boxQty || 1);
    const boxSaleAmount = Number(box.customBoxAmount) || 0;
    const divisorLadi = packedLadi > 0 ? packedLadi : 1;
    const sellPricePerLadi = boxSaleAmount / divisorLadi;

    const components: BillProfitComponentBreakdown[] = [];
    let boxBuyCost = 0;

    box.items.forEach((comp) => {
      if (comp.pieceQty <= 0) return;
      const prod = findProd(comp.productId, comp.productName);
      const buyPerLadi = resolveProductBuyPricePerLadi(
        prod,
        prod?.packSize || packedLadi || 21,
        sellPricePerLadi
      );
      const profitPerLadi = sellPricePerLadi - buyPerLadi;
      const compSell = comp.pieceQty * sellPricePerLadi;
      const compBuy = comp.pieceQty * buyPerLadi;
      const compProfit = compSell - compBuy;

      boxBuyCost += compBuy;
      components.push({
        productId: comp.productId,
        productName: comp.productName,
        ladiQty: comp.pieceQty,
        isFreeScheme: false,
        sellPricePerLadi,
        buyPricePerLadi: buyPerLadi,
        profitPerLadi,
        totalSellAmount: compSell,
        totalBuyCost: compBuy,
        totalProfit: compProfit,
      });
    });

    const boxProfit = boxSaleAmount - boxBuyCost;
    const avgBuyPerLadi = divisorLadi > 0 ? boxBuyCost / divisorLadi : 0;
    const avgProfitPerLadi = sellPricePerLadi - avgBuyPerLadi;

    const cleanBoxName = box.boxName.trim();
    const prefixHasBox = /^\d+\s*box/i.test(cleanBoxName);
    const title = prefixHasBox ? cleanBoxName : `${boxCount} Box ${cleanBoxName}`;
    const subtitle = box.items
      .filter((c) => c.pieceQty > 0)
      .map((c) => `${c.productName} (${c.pieceQty} Ladi)`)
      .join(', ');

    let qtyText = `${boxCount} Box (${packedLadi} Ladi)`;
    if (freeLadi > 0) {
      qtyText += ` + ${freeLadi} Free`;
    }

    lines.push({
      id: box.id,
      isMixBox: true,
      title,
      subtitle,
      qtyText,
      boxQty: boxCount,
      packedLadiQty: packedLadi,
      freeLadiQty: freeLadi,
      totalLadiQty: packedLadi,
      totalSellAmount: boxSaleAmount,
      totalBuyCost: boxBuyCost,
      totalProfit: boxProfit,
      sellPricePerLadi,
      buyPricePerLadi: avgBuyPerLadi,
      profitPerLadi: avgProfitPerLadi,
      isCustomPrice: Math.abs(boxSaleAmount - (box.calculatedAmount || 0)) > 0.01,
      originalAmount: box.calculatedAmount,
      components,
    });

    totalLadiSold += packedLadi;
    totalBoxesSold += boxCount;
    subtotalSaleAmount += boxSaleAmount;
    totalBuyCost += boxBuyCost;
  });

  // 2. Process Remaining Unpacked / Regular Items (Packs or Single Ladi with Default or Custom Price)
  const packedMap = getPackedLadiByProductMap(validMixBoxes);

  bill.items.forEach((item) => {
    const packSize = item.packSize > 0 ? item.packSize : 1;
    const totalBilledLadi = item.cartonQty * packSize + item.pieceQty;
    const packedForThis = packedMap.get(item.productId) || 0;
    const remainingBilledLadi = Math.max(0, totalBilledLadi - packedForThis);
    const freeLadi = item.freePieceQty || 0;

    if (remainingBilledLadi <= 0 && freeLadi <= 0) {
      return; // Completely packed inside Mix Boxes
    }

    let remCartonQty = 0;
    let remPieceQty = 0;
    let remAmount = 0;

    if (packedForThis === 0) {
      remCartonQty = item.cartonQty;
      remPieceQty = item.pieceQty;
      remAmount = item.totalAmount;
    } else {
      if (item.cartonQty > 0 && remainingBilledLadi >= packSize) {
        remCartonQty = Math.floor(remainingBilledLadi / packSize);
        remPieceQty = remainingBilledLadi % packSize;
        remAmount = remCartonQty * item.cartonPrice + remPieceQty * item.piecePrice;
      } else {
        remCartonQty = 0;
        remPieceQty = remainingBilledLadi;
        remAmount = remainingBilledLadi * item.piecePrice;
      }
    }

    const effectiveLadiCount = remainingBilledLadi > 0 ? remainingBilledLadi : freeLadi;
    const sellPricePerLadi = remainingBilledLadi > 0 ? remAmount / remainingBilledLadi : 0;

    const prod = findProd(item.productId, item.productName);
    let buyPricePerLadi = 0;

    if (item.productId === 'old-pad-bill-item' && !prod) {
      buyPricePerLadi = sellPricePerLadi;
    } else if (prod) {
      buyPricePerLadi = resolveProductBuyPricePerLadi(prod, packSize, sellPricePerLadi);
    }

    const profitPerLadi = sellPricePerLadi - buyPricePerLadi;
    const lineBuyCost = remainingBilledLadi * buyPricePerLadi;
    const lineProfit = remAmount - lineBuyCost;

    let qtyText = '';
    if (remCartonQty > 0 && remPieceQty > 0) {
      qtyText = `${remCartonQty} Box + ${remPieceQty} Ladi (${remainingBilledLadi} Ladi)`;
    } else if (remCartonQty > 0) {
      qtyText = `${remCartonQty} Box (${remainingBilledLadi} Ladi)`;
    } else {
      qtyText = `${remPieceQty} Ladi`;
    }
    if (freeLadi > 0) {
      qtyText += ` + ${freeLadi} Free`;
    }

    const defaultExpectedAmount = prod
      ? remCartonQty * prod.salePriceCarton + remPieceQty * prod.salePricePiece
      : remAmount;
    const isCustomPrice =
      prod !== undefined && Math.abs(remAmount - defaultExpectedAmount) > 0.01;

    lines.push({
      id: `${bill.id}-${item.productId}`,
      isMixBox: false,
      title: item.productName,
      subtitle:
        remCartonQty > 0 ? `1 Box = ${packSize} Ladi` : 'Loose / Single Ladi',
      qtyText,
      boxQty: remCartonQty,
      packedLadiQty: remainingBilledLadi,
      freeLadiQty: freeLadi,
      totalLadiQty: effectiveLadiCount,
      totalSellAmount: remAmount,
      totalBuyCost: lineBuyCost,
      totalProfit: lineProfit,
      sellPricePerLadi,
      buyPricePerLadi,
      profitPerLadi,
      isCustomPrice,
      originalAmount: defaultExpectedAmount,
      components: [
        {
          productId: item.productId,
          productName: item.productName,
          ladiQty: remainingBilledLadi,
          isFreeScheme: false,
          sellPricePerLadi,
          buyPricePerLadi,
          profitPerLadi,
          totalSellAmount: remAmount,
          totalBuyCost: lineBuyCost,
          totalProfit: lineProfit,
        },
      ],
    });

    totalLadiSold += remainingBilledLadi;
    totalBoxesSold += remCartonQty;
    subtotalSaleAmount += remAmount;
    totalBuyCost += lineBuyCost;
  });

  const discountAmount = Number(bill.discount) || 0;
  const totalSaleAmount = Number(bill.totalAmount) ?? Math.max(0, subtotalSaleAmount - discountAmount);
  const totalProfit = totalSaleAmount - totalBuyCost;

  const avgSellPricePerLadi = totalLadiSold > 0 ? totalSaleAmount / totalLadiSold : 0;
  const avgBuyPricePerLadi = totalLadiSold > 0 ? totalBuyCost / totalLadiSold : 0;
  const avgProfitPerLadi = avgSellPricePerLadi - avgBuyPricePerLadi;
  const marginPercent = totalSaleAmount > 0 ? (totalProfit / totalSaleAmount) * 100 : 0;

  return {
    billId: bill.id,
    billNumber: bill.billNumber,
    customerName: bill.customerName || 'Cash Customer',
    customerPhone: bill.customerPhone,
    createdAt: bill.createdAt,
    paymentMethod: bill.paymentMethod,
    isUdharPaid: bill.isUdharPaid,
    isOldPadBill: bill.isOldPadBill,
    totalLadiSold,
    totalBoxesSold,
    subtotalSaleAmount,
    discountAmount,
    totalSaleAmount,
    totalBuyCost,
    totalProfit,
    avgSellPricePerLadi,
    avgBuyPricePerLadi,
    avgProfitPerLadi,
    marginPercent,
    lines,
  };
}

export interface DailyDataPoint {
  dateKey: string;      // YYYY-MM-DD
  label: string;        // e.g., "05 Nov" or "Mon"
  total: number;
  cash: number;
  upi: number;
  udhar: number;
  billCount: number;
}

export interface MonthlyDataPoint {
  monthKey: string;     // YYYY-MM
  label: string;        // e.g., "Nov 2026"
  shortLabel: string;   // e.g., "Nov"
  total: number;
  cash: number;
  upi: number;
  udhar: number;
  billCount: number;
}

export interface QuarterlyDataPoint {
  quarterKey: string;   // e.g., "2026-Q4"
  label: string;        // e.g., "Q4 2026"
  quarterName: string;  // e.g., "Q4 (Oct-Dec)"
  total: number;
  cash: number;
  upi: number;
  udhar: number;
  billCount: number;
}

export interface CustomerUdharItem {
  customerName: string;
  customerPhone?: string;
  totalPending: number;
  totalSettled: number;
  totalBills: number;
  pendingBillsCount: number;
  lastBillDate: string;
}

/**
 * Generate last N days data points for Daily chart
 */
export function getDailySalesData(bills: Bill[], daysCount: number = 7): DailyDataPoint[] {
  const result: DailyDataPoint[] = [];
  const now = new Date();

  // Create empty slots for each day in range (from (daysCount - 1) days ago to today)
  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dateKey = d.toISOString().split('T')[0];
    const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    
    result.push({
      dateKey,
      label,
      total: 0,
      cash: 0,
      upi: 0,
      udhar: 0,
      billCount: 0,
    });
  }

  const map = new Map<string, DailyDataPoint>();
  result.forEach((pt) => map.set(pt.dateKey, pt));

  bills.forEach((b) => {
    const bDateKey = new Date(b.createdAt).toISOString().split('T')[0];
    const point = map.get(bDateKey);
    if (point) {
      point.total += b.totalAmount;
      point.billCount += 1;
      if (b.paymentMethod === 'cash') point.cash += b.totalAmount;
      else if (b.paymentMethod === 'upi') point.upi += b.totalAmount;
      else if (b.paymentMethod === 'udhar') {
        const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
        point.udhar += Math.max(0, b.totalAmount - paid);
      }
    }

    // Also include payments collected on their payment date
    if (b.payments && b.payments.length > 0) {
      b.payments.forEach((p) => {
        const pDateKey = new Date(p.date || p.createdAt).toISOString().split('T')[0];
        const pPoint = map.get(pDateKey);
        if (pPoint) {
          if (p.paymentMethod === 'cash') pPoint.cash += p.amount;
          else if (p.paymentMethod === 'upi') pPoint.upi += p.amount;
        }
      });
    }
  });

  return result;
}

/**
 * Generate Monthly data points for current year or last 6/12 months
 */
export function getMonthlySalesData(bills: Bill[], monthsCount: number = 6): MonthlyDataPoint[] {
  const result: MonthlyDataPoint[] = [];
  const now = new Date();

  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const monthKey = `${year}-${month}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    const shortLabel = d.toLocaleDateString('en-IN', { month: 'short' });

    result.push({
      monthKey,
      label,
      shortLabel,
      total: 0,
      cash: 0,
      upi: 0,
      udhar: 0,
      billCount: 0,
    });
  }

  const map = new Map<string, MonthlyDataPoint>();
  result.forEach((pt) => map.set(pt.monthKey, pt));

  bills.forEach((b) => {
    const d = new Date(b.createdAt);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const monthKey = `${year}-${month}`;
    const point = map.get(monthKey);
    if (point) {
      point.total += b.totalAmount;
      point.billCount += 1;
      if (b.paymentMethod === 'cash') point.cash += b.totalAmount;
      else if (b.paymentMethod === 'upi') point.upi += b.totalAmount;
      else if (b.paymentMethod === 'udhar') point.udhar += b.totalAmount;
    }
  });

  return result;
}

/**
 * Generate Quarterly data points (Q1: Jan-Mar, Q2: Apr-Jun, Q3: Jul-Sep, Q4: Oct-Dec)
 */
export function getQuarterlySalesData(bills: Bill[], year: number = new Date().getFullYear()): QuarterlyDataPoint[] {
  const quarters: QuarterlyDataPoint[] = [
    {
      quarterKey: `${year}-Q1`,
      label: `Q1 ${year}`,
      quarterName: 'Q1 (Jan - Mar)',
      total: 0,
      cash: 0,
      upi: 0,
      udhar: 0,
      billCount: 0,
    },
    {
      quarterKey: `${year}-Q2`,
      label: `Q2 ${year}`,
      quarterName: 'Q2 (Apr - Jun)',
      total: 0,
      cash: 0,
      upi: 0,
      udhar: 0,
      billCount: 0,
    },
    {
      quarterKey: `${year}-Q3`,
      label: `Q3 ${year}`,
      quarterName: 'Q3 (Jul - Sep)',
      total: 0,
      cash: 0,
      upi: 0,
      udhar: 0,
      billCount: 0,
    },
    {
      quarterKey: `${year}-Q4`,
      label: `Q4 ${year}`,
      quarterName: 'Q4 (Oct - Dec)',
      total: 0,
      cash: 0,
      upi: 0,
      udhar: 0,
      billCount: 0,
    },
  ];

  bills.forEach((b) => {
    const d = new Date(b.createdAt);
    if (d.getFullYear() === year) {
      const month = d.getMonth(); // 0 to 11
      const qIndex = Math.floor(month / 3);
      if (quarters[qIndex]) {
        quarters[qIndex].total += b.totalAmount;
        quarters[qIndex].billCount += 1;
        if (b.paymentMethod === 'cash') quarters[qIndex].cash += b.totalAmount;
        else if (b.paymentMethod === 'upi') quarters[qIndex].upi += b.totalAmount;
        else if (b.paymentMethod === 'udhar') quarters[qIndex].udhar += b.totalAmount;
      }
    }
  });

  return quarters;
}

/**
 * Customer-wise Udhar aggregation
 */
export function getCustomerUdharSummary(bills: Bill[]): CustomerUdharItem[] {
  const map = new Map<string, CustomerUdharItem>();

  bills.forEach((b) => {
    if (b.paymentMethod === 'udhar') {
      const key = b.customerName.trim().toLowerCase();
      const existing = map.get(key) || {
        customerName: b.customerName,
        customerPhone: b.customerPhone,
        totalPending: 0,
        totalSettled: 0,
        totalBills: 0,
        pendingBillsCount: 0,
        lastBillDate: b.createdAt,
      };

      existing.totalBills += 1;
      if (!existing.customerPhone && b.customerPhone) {
        existing.customerPhone = b.customerPhone;
      }
      if (new Date(b.createdAt) > new Date(existing.lastBillDate)) {
        existing.lastBillDate = b.createdAt;
      }

      const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
      const remaining = Math.max(0, b.totalAmount - paid);

      existing.totalSettled += paid;
      existing.totalPending += remaining;
      if (!b.isUdharPaid && remaining > 0) {
        existing.pendingBillsCount += 1;
      }

      map.set(key, existing);
    }
  });

  return Array.from(map.values()).sort((a, b) => b.totalPending - a.totalPending);
}

/**
 * Udhar overview metrics
 */
export function getUdharOverallMetrics(bills: Bill[]) {
  let totalUdharGiven = 0;
  let totalUdharSettled = 0;
  let totalPendingUdhar = 0;
  let pendingCount = 0;
  let settledCount = 0;

  bills.forEach((b) => {
    if (b.paymentMethod === 'udhar') {
      totalUdharGiven += b.totalAmount;
      const paid = b.paidAmount || (b.isUdharPaid ? b.totalAmount : 0);
      const remaining = Math.max(0, b.totalAmount - paid);
      totalUdharSettled += paid;
      totalPendingUdhar += remaining;
      if (b.isUdharPaid || remaining === 0) {
        settledCount += 1;
      } else {
        pendingCount += 1;
      }
    }
  });

  const recoveryRate = totalUdharGiven > 0 ? (totalUdharSettled / totalUdharGiven) * 100 : 100;

  return {
    totalUdharGiven,
    totalUdharSettled,
    totalPendingUdhar,
    pendingCount,
    settledCount,
    recoveryRate,
  };
}

/**
 * Top selling items
 */
export function getTopSellingProducts(bills: Bill[]) {
  const map = new Map<string, { productName: string; totalRevenue: number; totalPieces: number; billCount: number }>();

  bills.forEach((b) => {
    b.items.forEach((item) => {
      const existing = map.get(item.productId) || {
        productName: item.productName,
        totalRevenue: 0,
        totalPieces: 0,
        billCount: 0,
      };

      existing.totalRevenue += item.totalAmount;
      existing.totalPieces += (item.cartonQty * item.packSize) + item.pieceQty;
      existing.billCount += 1;
      map.set(item.productId, existing);
    });
  });

  return Array.from(map.values())
    .sort((a, b) => b.totalRevenue - a.totalRevenue)
    .slice(0, 5);
}

export interface MonthlyProfitPoint {
  monthKey: string;
  label: string;
  shortLabel: string;
  profit: number; // True Net Profit (Gross Profit - Expenses)
  grossProfit: number; // Gross Profit from Sales
  expenses: number; // Shop Expenses for the month
  revenue: number;
  cost: number;
  marginPercent: number;
}

/**
 * Monthly profit trend calculation with true Net Profit accounting for shop expenses
 */
export function getMonthlyProfitTrends(
  bills: Bill[],
  products: Product[],
  monthsCount: number = 6,
  expenses: Expense[] = []
): MonthlyProfitPoint[] {
  const productMap = new Map<string, Product>();
  products.forEach((p) => productMap.set(p.id, p));

  const result: MonthlyProfitPoint[] = [];
  const now = new Date();

  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const monthKey = `${year}-${month}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    const shortLabel = d.toLocaleDateString('en-IN', { month: 'short' });

    result.push({
      monthKey,
      label,
      shortLabel,
      profit: 0,
      grossProfit: 0,
      expenses: 0,
      revenue: 0,
      cost: 0,
      marginPercent: 0,
    });
  }

  const map = new Map<string, MonthlyProfitPoint>();
  result.forEach((pt) => map.set(pt.monthKey, pt));

  // 1. Calculate revenue and goods cost from bills using unified custom-price profit breakdown
  bills.forEach((b) => {
    const d = new Date(b.createdAt);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const monthKey = `${year}-${month}`;
    const point = map.get(monthKey);

    if (point) {
      const breakdown = calculateBillProfitBreakdown(b, productMap);
      point.revenue += breakdown.totalSaleAmount;
      point.cost += breakdown.totalBuyCost;
    }
  });

  // 2. Attribute daily shop expenses (tea, wages, transport, etc.)
  expenses.forEach((exp) => {
    const d = new Date(exp.date || exp.createdAt);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const monthKey = `${year}-${month}`;
    const point = map.get(monthKey);

    if (point) {
      point.expenses += exp.amount;
    }
  });

  result.forEach((pt) => {
    const gross = Math.max(0, Math.round(pt.revenue - pt.cost));
    pt.grossProfit = gross;
    pt.expenses = Math.round(pt.expenses);
    // True Net Profit: Gross Profit minus operating expenses
    pt.profit = Math.round(gross - pt.expenses);
    pt.revenue = Math.round(pt.revenue);
    pt.cost = Math.round(pt.cost);
    pt.marginPercent = pt.revenue > 0 ? Math.round((pt.profit / pt.revenue) * 100) : 0;
  });

  return result;
}

export interface CategoryPerformanceItem {
  name: string;
  value: number; // Revenue in INR
  pieces: number;
  percentage: number;
  color: string;
}

const CATEGORY_COLORS = [
  '#10b981', // Emerald
  '#3b82f6', // Blue
  '#f59e0b', // Amber
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#64748b', // Slate
];

/**
 * Category-wise inventory performance for Pie chart
 */
export function getCategoryPerformance(
  bills: Bill[],
  products: Product[]
): CategoryPerformanceItem[] {
  const prodCategoryMap = new Map<string, string>();
  products.forEach((p) => {
    prodCategoryMap.set(p.id, p.category || 'General Grocery');
    prodCategoryMap.set(p.name, p.category || 'General Grocery');
  });

  const catMap = new Map<string, { value: number; pieces: number }>();

  bills.forEach((b) => {
    b.items.forEach((item) => {
      const cat = prodCategoryMap.get(item.productId) || prodCategoryMap.get(item.productName) || 'General Grocery';
      const existing = catMap.get(cat) || { value: 0, pieces: 0 };
      existing.value += item.totalAmount;
      existing.pieces += (item.cartonQty * item.packSize) + item.pieceQty;
      catMap.set(cat, existing);
    });
  });

  const totalRev = Array.from(catMap.values()).reduce((acc, curr) => acc + curr.value, 0);

  const list = Array.from(catMap.entries()).map(([name, data], idx) => ({
    name,
    value: Math.round(data.value),
    pieces: data.pieces,
    percentage: totalRev > 0 ? Math.round((data.value / totalRev) * 100) : 0,
    color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
  }));

  return list.sort((a, b) => b.value - a.value);
}

export interface StockedItemPieData {
  name: string;
  pieces: number;
  cartons: number;
  loosePieces: number;
  stockValue: number;
  percentage: number;
  color: string;
}

const STOCK_PALETTE = [
  '#059669', // Emerald
  '#0284c7', // Sky
  '#d97706', // Amber
  '#7c3aed', // Purple
  '#db2777', // Rose
  '#0d9488', // Teal
  '#ea580c', // Orange
  '#4f46e5', // Indigo
  '#65a30d', // Lime
  '#475569', // Slate
];

/**
 * Calculates stock distribution across all items in godown for visual pie chart
 */
export function getStockItemsDistribution(products: Product[]): StockedItemPieData[] {
  let totalGodownValue = 0;

  const items = products.map((p) => {
    const pack = p.packSize || 1;
    const costPerPiece = p.purchaseRateCarton / pack;
    const value = Math.round(p.totalPieces * costPerPiece);
    const cartons = Math.floor(p.totalPieces / pack);
    const loosePieces = p.totalPieces % pack;
    totalGodownValue += value;

    return {
      name: p.name,
      pieces: p.totalPieces,
      cartons,
      loosePieces,
      stockValue: value,
      percentage: 0,
      color: '#059669',
    };
  });

  items.sort((a, b) => b.stockValue - a.stockValue);

  return items.map((it, idx) => ({
    ...it,
    percentage: totalGodownValue > 0 ? Math.round((it.stockValue / totalGodownValue) * 100) : 0,
    color: STOCK_PALETTE[idx % STOCK_PALETTE.length],
  }));
}


