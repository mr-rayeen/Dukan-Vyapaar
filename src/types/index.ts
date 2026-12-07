export type PaymentMethod = 'cash' | 'upi' | 'udhar';

export interface Product {
  id: string;
  name: string;
  hindiName?: string;
  category: string;
  barcode?: string;
  packSize: number; // 1 Carton = X Pieces (Permanently saved in master)
  totalPieces: number; // Single source of truth for stock!
  purchaseRateCarton: number; // Supplier rate per carton
  salePricePiece: number; // Selling price per loose piece
  salePriceCarton: number; // Selling price per full carton
  lowStockThresholdPieces: number; // Threshold in total pieces
  image?: string;
  images?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: 'sale' | 'purchase' | 'adjustment' | 'return';
  cartonQty: number;
  pieceQty: number;
  totalPiecesDelta: number; // negative for sale, positive for purchase
  remainingTotalPieces: number;
  referenceId?: string; // Bill ID or Purchase Bill ID
  notes?: string;
  timestamp: string;
}

export interface BillItem {
  productId: string;
  productName: string;
  packSize: number;
  cartonQty: number;
  pieceQty: number;
  freePieceQty?: number; // Scheme free ladi/pieces (not billed, but deducted from stock)
  totalPieces: number; // Total physical pieces leaving stock (cartonQty * packSize + pieceQty + freePieceQty)
  cartonPrice: number;
  piecePrice: number;
  totalAmount: number;
}

export interface BillingPresetItem {
  productId: string;
  cartonQty: number;
  pieceQty: number;
  freePieceQty?: number;
}

export interface BillingPreset {
  id: string;
  name: string;
  mode: 'random_mix' | 'fixed_bundle';
  categoryFilter?: string; // 'all' or specific category name
  randomItemCount?: number; // e.g., 12 different products
  pieceQtyPerItem?: number; // e.g., 1 ladi each
  fixedItems?: BillingPresetItem[];
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  billId?: string;
  billNumber?: string;
  customerName: string;
  customerPhone?: string;
  amount: number;
  paymentMethod: 'cash' | 'upi';
  notes?: string;
  date: string;
  createdAt: string;
}

export interface BillEditChange {
  field: string;
  oldValue: string;
  newValue: string;
}

export interface BillEditLog {
  id: string;
  editedAt: string;
  changes: BillEditChange[];
}

export interface MixBoxComponentItem {
  productId: string;
  productName: string;
  pieceQty: number; // How many ladi of this product are packed inside this Mix Box
  originalPiecePrice: number; // Original per-ladi rate
}

export interface MixBoxGroup {
  id: string;
  boxName: string; // e.g. "Namkeen Mix" or "Snacks Mix"
  category?: string;
  boxQty: number; // Usually 1 (e.g. 1 Box)
  targetLadiPerBox: number; // e.g. 20 Ladi or 12 Ladi
  totalPackedLadi: number; // Total ladi packed in this box group (e.g. 20)
  freeLadiQty: number; // Scheme free ladi on this mix box (e.g. +1 Free Ladi)
  freePouchQty?: number; // Scheme free ₹10 namkeen pouches on this mix box (1 Ladi = 10 Pouches)
  freeProductId?: string; // Product ID from which free ladi stock is deducted
  freeProductName?: string; // Name of free product
  calculatedAmount: number; // Auto sum of (pieceQty * originalPiecePrice)
  customBoxAmount: number; // Custom box rate entered by user
  items: MixBoxComponentItem[]; // Items and quantities inside this box
}

export interface Bill {
  id: string;
  billNumber: string; // e.g. INV-2026-1001 or PAD-101
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  items: BillItem[];
  mixBoxes?: MixBoxGroup[]; // Packed custom Mix Boxes (e.g. 1 Box Namkeen Mix (ItemA 5, ItemB 5...))
  subtotal: number;
  discount: number;
  totalAmount: number;
  cartSchemeFreeQty?: number; // Whole-cart scheme free ladi count (e.g. 20 ladi par 1 ladi free across entire cart)
  cartSchemeFreeProductId?: string; // Optional specific product ID given as free ladi for stock deduction
  cartSchemeFreeProductName?: string; // Name of free product or scheme note
  cartSchemeFreePouchQty?: number; // Whole-cart scheme free ₹10 namkeen pouch count (1 Ladi = 10 Pouches)
  cartSchemeFreePouchProductId?: string; // Product ID used to resolve buy price for free pouches
  cartSchemeFreePouchProductName?: string; // Name of product for free pouches
  paidAmount?: number; // Total amount paid towards this bill so far
  payments?: PaymentRecord[]; // Parted payment history for this specific bill
  paymentMethod: PaymentMethod;
  isUdharPaid: boolean;
  isOldPadBill?: boolean; // True when bill is entered from an old physical pad/register
  noStockDeduction?: boolean; // True when bill should NOT deduct or restore inventory stock
  padNotes?: string; // Optional remark or old pad reference note
  isEdited?: boolean; // True if bill has been edited after creation
  lastEditedAt?: string; // ISO timestamp of latest edit
  editHistory?: BillEditLog[]; // Log of old vs new values and edit timestamps
  createdAt: string;
  updatedAt?: string;
}

export interface SupplierPurchaseItem {
  productName: string;
  category?: string; // Category selected or created during bill review
  matchedProductId?: string; // If already in master
  isNewProduct: boolean;
  packSize: number; // Saved pack size if existing, or chosen by user if new
  isPackSizeLocked: boolean; // Locked for existing products
  cartonQty: number;
  pieceQty: number;
  rate: number;
  rateType: 'carton' | 'piece';
  totalAmount: number;
  confidence: 'high' | 'medium' | 'low';
  salePriceCarton?: number; // Selling price per box (बिक्री भाव बॉक्स)
  salePricePiece?: number;  // Selling price per ladi (बिक्री भाव लड़ी)
}

export interface SupplierPurchase {
  id: string;
  invoiceNumber: string;
  supplierName: string;
  invoiceDate: string;
  totalAmount: number;
  items: SupplierPurchaseItem[];
  scannedAt: string;
}

export interface UdharSettlement {
  id: string;
  billId: string;
  customerName: string;
  amountSettled: number;
  settledAt: string;
  paymentMethod: 'cash' | 'upi';
  notes?: string;
}

export type ExpenseCategory =
  | 'tea_snacks'     // चाय व नाश्ता
  | 'transport'      // भाड़ा व ट्रांसपोर्ट
  | 'wages'          // मजदूरी व पगार
  | 'electricity'    // बिजली बिल व दुकान खर्च
  | 'rent'           // दुकान किराया
  | 'packaging'      // थैली व पैकिंग खर्च
  | 'other';         // अन्य विविध खर्च

export interface Expense {
  id: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  notes?: string;
  paymentMethod: 'cash' | 'upi';
  date: string; // ISO date string
  createdAt: string;
}

export interface ShopSettings {
  shopName: string;
  ownerName?: string;
  tagline: string;
  phone: string;
  address: string;
  gstNumber?: string;
  upiId?: string;
  upiPayeeName?: string;
  customQrImage?: string;
  currency: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentTransferRecord {
  id: string;
  kind: 'payment_switch' | 'balance_contra';
  fromMode: 'cash' | 'upi';
  toMode: 'cash' | 'upi';
  amount: number;
  billId?: string;
  billNumber?: string;
  paymentId?: string;
  isUdharRecovery?: boolean;
  customerName?: string;
  notes?: string;
  createdAt: string;
}

export type ActivityCategory =
  | 'billing'
  | 'edit'
  | 'payment'
  | 'inventory'
  | 'purchase'
  | 'expense'
  | 'customer'
  | 'settings';

export interface ActivityHistoryRecord {
  id: string;
  category: ActivityCategory;
  actionType:
    | 'bill_created'
    | 'bill_edited'
    | 'bill_deleted'
    | 'payment_collected'
    | 'payment_transferred'
    | 'product_added'
    | 'product_edited'
    | 'product_deleted'
    | 'stock_added'
    | 'stock_merged'
    | 'stock_audited'
    | 'purchase_added'
    | 'purchase_deleted'
    | 'expense_added'
    | 'expense_deleted'
    | 'customer_updated'
    | 'settings_updated';
  title: string;
  titleHi?: string;
  description: string;
  descriptionHi?: string;
  amount?: number;
  paymentMethod?: string;
  referenceId?: string;
  referenceNumber?: string;
  customerName?: string;
  details?: string[];
  timestamp: string;
}

