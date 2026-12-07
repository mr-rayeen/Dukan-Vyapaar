import {
  ActivityHistoryRecord,
  Bill,
  BillingPreset,
  CustomerRecord,
  Expense,
  PaymentTransferRecord,
  Product,
  ShopSettings,
  StockMovement,
  SupplierPurchase,
} from '../types';
import { composePieces } from './stockLogic';

const STORAGE_KEYS = {
  PRODUCTS: 'dukaan_products_v1',
  BILLS: 'dukaan_bills_v1',
  MOVEMENTS: 'dukaan_movements_v1',
  PURCHASES: 'dukaan_purchases_v1',
  SETTINGS: 'dukaan_settings_v1',
  EXPENSES: 'dukaan_expenses_v1',
  PRESETS: 'dukaan_billing_presets_v1',
  CUSTOMERS: 'dukaan_customers_v1',
  PAYMENT_TRANSFERS: 'dukaan_payment_transfers_v1',
  ACTIVITY_HISTORY: 'dukaan_activity_history_v1',
  MANUAL_DEMO_FLAG: 'dukaan_manual_demo_loaded_v1',
};

const DEMO_PRODUCT_IDS = new Set([
  'prod-1',
  'prod-2',
  'prod-3',
  'prod-4',
  'prod-5',
  'prod-6',
  'prod-7',
  'prod-8',
]);

const DEMO_BILL_IDS = new Set([
  'bill-1',
  'bill-2',
  'bill-3',
  'bill-4',
  'bill-5',
  'bill-6',
  'bill-7',
  'bill-8',
  'bill-9',
  'bill-10',
  'bill-11',
  'bill-12',
]);

const DEMO_PURCHASE_IDS = new Set(['pur-demo-1', 'pur-demo-2']);

const DEMO_EXPENSE_IDS = new Set(['exp-1', 'exp-2', 'exp-3', 'exp-4', 'exp-5', 'exp-6']);

export const PROVIDED_UPI_QR_PATH =
  '/assets/aistudio/Screenshot_2025-04-11-13-00-32-82_73b8f71215c375925abd18624296fb43_c06a02e0.jpg';

export const DEFAULT_SETTINGS: ShopSettings = {
  shopName: 'Shree Krishna Traders & Store',
  tagline: 'Wholesale & Retail Groceries',
  phone: '9044432619',
  address: 'Shop No. 14, Main Mandi Bazar, Kanpur',
  gstNumber: '09AAACH7409R1ZZ',
  upiId: '9044432619@pz',
  upiPayeeName: 'SALMAN (HDFC BANK LTD)',
  customQrImage: PROVIDED_UPI_QR_PATH,
  currency: '₹',
};

export const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    name: 'Parle-G Gold Biscuits (100g)',
    hindiName: 'पारले-जी बिस्कुट',
    category: 'Biscuits & Snacks',
    barcode: '8901719101012',
    packSize: 24, // 1 Carton = 24 Pieces
    totalPieces: 1150, // 95 Cartons + 10 Pieces (prompt's exact example!)
    purchaseRateCarton: 240,
    salePricePiece: 12,
    salePriceCarton: 280,
    lowStockThresholdPieces: 48,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'prod-2',
    name: 'Maggi 2-Minute Masala Noodles (70g)',
    hindiName: 'मैगी मसाला नूडल्स',
    category: 'Instant Food',
    barcode: '8901058852331',
    packSize: 48, // 1 Carton = 48 Pieces
    totalPieces: 586, // 12 Cartons + 10 Pieces
    purchaseRateCarton: 600,
    salePricePiece: 14,
    salePriceCarton: 660,
    lowStockThresholdPieces: 96,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'prod-3',
    name: 'Tata Salt Vaccum Evaporated (1kg)',
    hindiName: 'टाटा नमक',
    category: 'Staples & Spices',
    barcode: '8901030010014',
    packSize: 25, // 1 Bag/Carton = 25 Pieces
    totalPieces: 310, // 12 Bags + 10 Pieces
    purchaseRateCarton: 550,
    salePricePiece: 28,
    salePriceCarton: 680,
    lowStockThresholdPieces: 50,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'prod-4',
    name: 'Dettol Original Bathing Soap (75g)',
    hindiName: 'डेटॉल साबुन',
    category: 'Personal Care',
    barcode: '8901396112015',
    packSize: 16, // 1 Carton = 16 Pieces
    totalPieces: 134, // 8 Cartons + 6 Pieces
    purchaseRateCarton: 560,
    salePricePiece: 40,
    salePriceCarton: 620,
    lowStockThresholdPieces: 32,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'prod-5',
    name: 'Frooti Fresh ' + "N" + ' Juicy Mango (160ml)',
    hindiName: 'फ्रूटी मैंगो',
    category: 'Beverages',
    barcode: '8901719124059',
    packSize: 30, // 1 Case = 30 Pieces
    totalPieces: 450, // 15 Cartons + 0 Pieces
    purchaseRateCarton: 250,
    salePricePiece: 10,
    salePriceCarton: 290,
    lowStockThresholdPieces: 60,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'prod-6',
    name: 'Aashirvaad Shudh Chakki Atta (5kg)',
    hindiName: 'आशीर्वाद चक्की आटा',
    category: 'Staples & Spices',
    barcode: '8901725181121',
    packSize: 6, // 1 Bundle = 6 Bags
    totalPieces: 8, // 1 Carton + 2 Pieces (Low stock demo!)
    purchaseRateCarton: 1260,
    salePricePiece: 235,
    salePriceCarton: 1380,
    lowStockThresholdPieces: 12,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'prod-7',
    name: 'Surf Excel Easy Wash Detergent (500g)',
    hindiName: 'सर्फ एक्सेल पाउडर',
    category: 'Household & Cleaning',
    barcode: '8901030725114',
    packSize: 12, // 1 Carton = 12 Pieces
    totalPieces: 5, // 0 Cartons + 5 Pieces (Low stock demo!)
    purchaseRateCarton: 760,
    salePricePiece: 75,
    salePriceCarton: 880,
    lowStockThresholdPieces: 24,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'prod-8',
    name: 'Red Bull Energy Drink (250ml Can)',
    hindiName: 'रेड बुल कैन',
    category: 'Beverages',
    barcode: '9002490100070',
    packSize: 24, // 1 Tray = 24 Cans
    totalPieces: 76, // 3 Trays + 4 Cans
    purchaseRateCarton: 2400,
    salePricePiece: 125,
    salePriceCarton: 2900,
    lowStockThresholdPieces: 24,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
];

export const INITIAL_BILLS: Bill[] = [
  {
    id: 'bill-1',
    billNumber: 'INV-2026-1001',
    customerName: 'Ramesh Kirana Store',
    customerPhone: '9823456789',
    items: [
      {
        productId: 'prod-1',
        productName: 'Parle-G Gold Biscuits (100g)',
        packSize: 24,
        cartonQty: 2,
        pieceQty: 5,
        totalPieces: 53,
        cartonPrice: 280,
        piecePrice: 12,
        totalAmount: 620,
      },
      {
        productId: 'prod-2',
        productName: 'Maggi 2-Minute Masala Noodles (70g)',
        packSize: 48,
        cartonQty: 1,
        pieceQty: 10,
        totalPieces: 58,
        cartonPrice: 660,
        piecePrice: 14,
        totalAmount: 800,
      },
    ],
    subtotal: 1420,
    discount: 20,
    totalAmount: 1400,
    paymentMethod: 'cash',
    isUdharPaid: true,
    createdAt: new Date(Date.now() - 3600000 * 4).toISOString(), // Today
  },
  {
    id: 'bill-2',
    billNumber: 'INV-2026-1002',
    customerName: 'Gupta Tea Stall',
    customerPhone: '9711223344',
    items: [
      {
        productId: 'prod-5',
        productName: "Frooti Fresh 'N' Juicy Mango (160ml)",
        packSize: 30,
        cartonQty: 2,
        pieceQty: 0,
        totalPieces: 60,
        cartonPrice: 290,
        piecePrice: 10,
        totalAmount: 580,
      },
      {
        productId: 'prod-3',
        productName: 'Tata Salt Vaccum Evaporated (1kg)',
        packSize: 25,
        cartonQty: 0,
        pieceQty: 5,
        totalPieces: 5,
        cartonPrice: 680,
        piecePrice: 28,
        totalAmount: 140,
      },
    ],
    subtotal: 720,
    discount: 0,
    totalAmount: 720,
    paymentMethod: 'upi',
    isUdharPaid: true,
    createdAt: new Date(Date.now() - 3600000 * 2).toISOString(), // Today
  },
  {
    id: 'bill-3',
    billNumber: 'INV-2026-1003',
    customerName: 'Sharma Ji Pan Bhandar',
    customerPhone: '9899001122',
    items: [
      {
        productId: 'prod-8',
        productName: 'Red Bull Energy Drink (250ml Can)',
        packSize: 24,
        cartonQty: 1,
        pieceQty: 6,
        totalPieces: 30,
        cartonPrice: 2900,
        piecePrice: 125,
        totalAmount: 3650,
      },
    ],
    subtotal: 3650,
    discount: 50,
    totalAmount: 3600,
    paymentMethod: 'udhar',
    isUdharPaid: false, // Outstanding Khata / Udhar!
    createdAt: new Date(Date.now() - 3600000 * 1).toISOString(), // Today
  },
  {
    id: 'bill-4',
    billNumber: 'INV-2026-0998',
    customerName: 'Verma Sweet House',
    customerPhone: '9812345670',
    items: [
      {
        productId: 'prod-4',
        productName: 'Fortune Sunlite Refined Oil (1L Pouch)',
        packSize: 12,
        cartonQty: 3,
        pieceQty: 0,
        totalPieces: 36,
        cartonPrice: 1680,
        piecePrice: 145,
        totalAmount: 5040,
      },
    ],
    subtotal: 5040,
    discount: 40,
    totalAmount: 5000,
    paymentMethod: 'cash',
    isUdharPaid: true,
    createdAt: new Date(Date.now() - 86400000 * 1).toISOString(), // Yesterday
  },
  {
    id: 'bill-5',
    billNumber: 'INV-2026-0995',
    customerName: 'Manoj General Store',
    customerPhone: '9988776655',
    items: [
      {
        productId: 'prod-7',
        productName: 'Surf Excel Quick Wash Detergent (500g)',
        packSize: 24,
        cartonQty: 2,
        pieceQty: 4,
        totalPieces: 52,
        cartonPrice: 1800,
        piecePrice: 78,
        totalAmount: 3912,
      },
    ],
    subtotal: 3912,
    discount: 12,
    totalAmount: 3900,
    paymentMethod: 'udhar',
    isUdharPaid: false, // Pending
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(), // 2 days ago
  },
  {
    id: 'bill-6',
    billNumber: 'INV-2026-0991',
    customerName: 'Chaudhary Dairy & Kirana',
    customerPhone: '9833445566',
    items: [
      {
        productId: 'prod-5',
        productName: "Frooti Fresh 'N' Juicy Mango (160ml)",
        packSize: 30,
        cartonQty: 4,
        pieceQty: 10,
        totalPieces: 130,
        cartonPrice: 290,
        piecePrice: 10,
        totalAmount: 1260,
      },
    ],
    subtotal: 1260,
    discount: 0,
    totalAmount: 1260,
    paymentMethod: 'upi',
    isUdharPaid: true,
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(), // 3 days ago
  },
  {
    id: 'bill-7',
    billNumber: 'INV-2026-0988',
    customerName: 'Pooja Daily Needs',
    customerPhone: '9876501234',
    items: [
      {
        productId: 'prod-1',
        productName: 'Parle-G Gold Biscuits (100g)',
        packSize: 24,
        cartonQty: 5,
        pieceQty: 0,
        totalPieces: 120,
        cartonPrice: 280,
        piecePrice: 12,
        totalAmount: 1400,
      },
    ],
    subtotal: 1400,
    discount: 0,
    totalAmount: 1400,
    paymentMethod: 'cash',
    isUdharPaid: true,
    createdAt: new Date(Date.now() - 86400000 * 5).toISOString(), // 5 days ago
  },
  {
    id: 'bill-8',
    billNumber: 'INV-2026-0980',
    customerName: 'Gupta Tea Stall',
    customerPhone: '9711223344',
    items: [
      {
        productId: 'prod-6',
        productName: 'Good Day Butter Cookies (65g)',
        packSize: 36,
        cartonQty: 3,
        pieceQty: 0,
        totalPieces: 108,
        cartonPrice: 650,
        piecePrice: 19,
        totalAmount: 1950,
      },
    ],
    subtotal: 1950,
    discount: 50,
    totalAmount: 1900,
    paymentMethod: 'udhar',
    isUdharPaid: true, // Recovered!
    createdAt: new Date(Date.now() - 86400000 * 6).toISOString(), // 6 days ago
  },
  {
    id: 'bill-9',
    billNumber: 'INV-2026-0940',
    customerName: 'Anand Super Market',
    customerPhone: '9844556677',
    items: [
      {
        productId: 'prod-4',
        productName: 'Fortune Sunlite Refined Oil (1L Pouch)',
        packSize: 12,
        cartonQty: 10,
        pieceQty: 0,
        totalPieces: 120,
        cartonPrice: 1680,
        piecePrice: 145,
        totalAmount: 16800,
      },
    ],
    subtotal: 16800,
    discount: 300,
    totalAmount: 16500,
    paymentMethod: 'upi',
    isUdharPaid: true,
    createdAt: new Date(Date.now() - 86400000 * 28).toISOString(), // ~1 month ago
  },
  {
    id: 'bill-10',
    billNumber: 'INV-2026-0910',
    customerName: 'Ramesh Kirana Store',
    customerPhone: '9823456789',
    items: [
      {
        productId: 'prod-2',
        productName: 'Maggi 2-Minute Masala Noodles (70g)',
        packSize: 48,
        cartonQty: 5,
        pieceQty: 0,
        totalPieces: 240,
        cartonPrice: 660,
        piecePrice: 14,
        totalAmount: 3300,
      },
    ],
    subtotal: 3300,
    discount: 100,
    totalAmount: 3200,
    paymentMethod: 'udhar',
    isUdharPaid: false, // Pending
    createdAt: new Date(Date.now() - 86400000 * 45).toISOString(), // 1.5 months ago
  },
  {
    id: 'bill-11',
    billNumber: 'INV-2026-0850',
    customerName: 'Sanjay Provision Store',
    customerPhone: '9899112233',
    items: [
      {
        productId: 'prod-8',
        productName: 'Red Bull Energy Drink (250ml Can)',
        packSize: 24,
        cartonQty: 4,
        pieceQty: 0,
        totalPieces: 96,
        cartonPrice: 2900,
        piecePrice: 125,
        totalAmount: 11600,
      },
    ],
    subtotal: 11600,
    discount: 200,
    totalAmount: 11400,
    paymentMethod: 'cash',
    isUdharPaid: true,
    createdAt: new Date(Date.now() - 86400000 * 75).toISOString(), // 2.5 months ago
  },
  {
    id: 'bill-12',
    billNumber: 'INV-2026-0780',
    customerName: 'Sharma Ji Pan Bhandar',
    customerPhone: '9899001122',
    items: [
      {
        productId: 'prod-5',
        productName: "Frooti Fresh 'N' Juicy Mango (160ml)",
        packSize: 30,
        cartonQty: 10,
        pieceQty: 0,
        totalPieces: 300,
        cartonPrice: 290,
        piecePrice: 10,
        totalAmount: 2900,
      },
    ],
    subtotal: 2900,
    discount: 100,
    totalAmount: 2800,
    paymentMethod: 'udhar',
    isUdharPaid: true, // Recovered!
    createdAt: new Date(Date.now() - 86400000 * 110).toISOString(), // Previous quarter
  },
];

export function getStoredSettings(): ShopSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: ShopSettings = JSON.parse(raw);
    let modified = false;
    if (!parsed.upiId || parsed.upiId === 'shreekrishnatraders@upi') {
      parsed.upiId = '9044432619@pz';
      modified = true;
    }
    if (!parsed.upiPayeeName) {
      parsed.upiPayeeName = 'SALMAN (HDFC BANK LTD)';
      modified = true;
    }
    if (!parsed.customQrImage) {
      parsed.customQrImage = PROVIDED_UPI_QR_PATH;
      modified = true;
    }
    if (parsed.tagline && parsed.tagline.includes('थोक एवं फुटकर विक्रेता')) {
      parsed.tagline =
        parsed.tagline.replace(/\s*\|\s*थोक एवं फुटकर विक्रेता/g, '').trim() ||
        'Wholesale & Retail Groceries';
      modified = true;
    }
    if (modified) {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(parsed));
    }
    return parsed;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveStoredSettings(settings: ShopSettings): void {
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
}

const IDB_NAME = 'dukaan_image_vault_db';
const IDB_STORE = 'product_images';

function openImageVaultDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function extractProductImageList(p: Pick<Product, 'image' | 'images'>): string[] {
  const list: string[] = [];
  if (Array.isArray(p.images)) {
    for (const img of p.images) {
      if (img && typeof img === 'string' && !list.includes(img)) {
        list.push(img);
      }
    }
  }
  if (p.image && typeof p.image === 'string' && !list.includes(p.image)) {
    list.unshift(p.image);
  }
  return list;
}

/**
 * Persists all product image arrays into IndexedDB (unlimited browser quota)
 * so photos are never lost even if localStorage reaches its 5MB cap.
 */
export async function saveProductImagesToIDB(products: Product[]): Promise<void> {
  const db = await openImageVaultDB();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    const activeIds = new Set<string>();

    for (const p of products) {
      if (!p || !p.id) continue;
      activeIds.add(p.id);
      const imgs = extractProductImageList(p);
      if (imgs.length > 0) {
        store.put(imgs, p.id);
      } else {
        store.delete(p.id);
      }
    }
  } catch {
    // Ignore IDB write error
  }
}

/**
 * Loads all product image arrays from IndexedDB on startup to hydrate products.
 */
export async function loadAllProductImagesFromIDB(): Promise<Record<string, string[]>> {
  const db = await openImageVaultDB();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const result: Record<string, string[]> = {};
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = (e) => {
        const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (cursor) {
          if (typeof cursor.key === 'string' && Array.isArray(cursor.value)) {
            result[cursor.key] = cursor.value;
          }
          cursor.continue();
        } else {
          resolve(result);
        }
      };
      cursorReq.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

function hydrateProductImagesInMemory(p: Product): Product {
  const imgs = extractProductImageList(p);
  if (imgs.length === 0) {
    return { ...p, image: undefined, images: undefined };
  }
  return {
    ...p,
    image: imgs[0],
    images: imgs,
  };
}

export function getStoredProducts(): Product[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const isManualDemo = localStorage.getItem(STORAGE_KEYS.MANUAL_DEMO_FLAG) === 'true';
    const baseList: Product[] = !isManualDemo
      ? parsed.filter((p: Product) => p && !DEMO_PRODUCT_IDS.has(p.id))
      : parsed;

    return baseList.map(hydrateProductImagesInMemory);
  } catch {
    return [];
  }
}

export function saveStoredProducts(products: Product[]): void {
  // 1. Always back up full multi-photo arrays to IndexedDB asynchronously
  void saveProductImagesToIDB(products);

  // 2. Deduplicate `image` vs `images` for localStorage serialization
  // (storing `image` when 1 photo, or `images` when >1 photo, eliminating 2x duplication)
  const deduplicatedForStorage = products.map((p) => {
    const imgs = extractProductImageList(p);
    const copy: Product = { ...p };
    if (imgs.length === 0) {
      delete copy.image;
      delete copy.images;
    } else if (imgs.length === 1) {
      copy.image = imgs[0];
      delete copy.images;
    } else {
      delete copy.image;
      copy.images = imgs;
    }
    return copy;
  });

  // Tier 1: Direct save of deduplicated products
  try {
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(deduplicatedForStorage));
    return;
  } catch {
    // QuotaExceededError — proceed to Tier 2
  }

  // Tier 2: Trim old stock movement logs in localStorage to free space and retry
  try {
    const rawMov = localStorage.getItem(STORAGE_KEYS.MOVEMENTS);
    if (rawMov) {
      const parsedMov = JSON.parse(rawMov);
      if (Array.isArray(parsedMov) && parsedMov.length > 200) {
        localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(parsedMov.slice(0, 200)));
      }
    }
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(deduplicatedForStorage));
    return;
  } catch {
    // Proceed to Tier 3
  }

  // Tier 3: Keep only primary thumbnail (`image: imgs[0]`) in localStorage
  // (full carousel photos remain in IndexedDB & React state)
  const primaryOnlyForStorage = products.map((p) => {
    const imgs = extractProductImageList(p);
    const copy: Product = { ...p };
    delete copy.images;
    if (imgs.length > 0) {
      copy.image = imgs[0];
    } else {
      delete copy.image;
    }
    return copy;
  });

  try {
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(primaryOnlyForStorage));
    return;
  } catch {
    // Proceed to Tier 4
  }

  // Tier 4: Offload largest base64 strings from localStorage (stored in IndexedDB) until it fits
  const slimmed = primaryOnlyForStorage.map((p) => ({ ...p }));
  const indicesByImageSize = slimmed
    .map((p, idx) => ({ idx, len: p.image ? p.image.length : 0 }))
    .filter((item) => item.len > 0)
    .sort((a, b) => b.len - a.len);

  for (const { idx } of indicesByImageSize) {
    delete slimmed[idx].image;
    try {
      localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(slimmed));
      return;
    } catch {
      // Continue offloading next largest image to IndexedDB
    }
  }
}

export function getStoredBills(): Bill[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BILLS);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const isManualDemo = localStorage.getItem(STORAGE_KEYS.MANUAL_DEMO_FLAG) === 'true';
    if (!isManualDemo) {
      const cleaned = parsed.filter((b: Bill) => b && !DEMO_BILL_IDS.has(b.id));
      if (cleaned.length !== parsed.length) {
        localStorage.setItem(STORAGE_KEYS.BILLS, JSON.stringify(cleaned));
      }
      return cleaned;
    }
    return parsed;
  } catch {
    return [];
  }
}

export function saveStoredBills(bills: Bill[]): void {
  localStorage.setItem(STORAGE_KEYS.BILLS, JSON.stringify(bills));
}

export function getStoredMovements(): StockMovement[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.MOVEMENTS);
    if (!raw) return [];
    const parsed: StockMovement[] = JSON.parse(raw);
    const seen = new Set<string>();
    let hasModified = false;
    const sanitized = parsed.map((m, idx) => {
      let id = m.id;
      if (!id || seen.has(id)) {
        id = `mov-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`;
        hasModified = true;
      }
      seen.add(id);
      return { ...m, id };
    });
    if (hasModified) {
      saveStoredMovements(sanitized);
    }
    return sanitized;
  } catch {
    return [];
  }
}

export function saveStoredMovements(movements: StockMovement[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(movements));
  } catch {
    // If quota is tight, keep latest 200 movements
    try {
      localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(movements.slice(0, 200)));
    } catch {
      // Non-critical history log
    }
  }
}

export const INITIAL_PURCHASES: SupplierPurchase[] = [
  {
    id: 'pur-demo-1',
    invoiceNumber: 'PB-2026-8841',
    supplierName: 'Shree Ganesh FMCG Distributors',
    invoiceDate: new Date(Date.now() - 3600000 * 5).toISOString().split('T')[0],
    totalAmount: 7200,
    scannedAt: new Date(Date.now() - 3600000 * 5).toISOString(),
    items: [
      {
        productName: 'Parle-G Gold Biscuits (100g)',
        matchedProductId: 'prod-1',
        isNewProduct: false,
        category: 'Biscuits & Snacks',
        packSize: 24,
        isPackSizeLocked: true,
        cartonQty: 10,
        pieceQty: 0,
        rate: 240,
        rateType: 'carton',
        totalAmount: 2400,
        confidence: 'high',
        salePriceCarton: 280,
        salePricePiece: 12,
      },
      {
        productName: 'Maggi 2-Minute Masala Noodles (70g)',
        matchedProductId: 'prod-2',
        isNewProduct: false,
        category: 'Instant Food',
        packSize: 48,
        isPackSizeLocked: true,
        cartonQty: 8,
        pieceQty: 0,
        rate: 600,
        rateType: 'carton',
        totalAmount: 4800,
        confidence: 'high',
        salePriceCarton: 660,
        salePricePiece: 14,
      },
    ],
  },
  {
    id: 'pur-demo-2',
    invoiceNumber: 'PB-2026-8790',
    supplierName: 'Monarko Namkeen Wholesale Agency',
    invoiceDate: new Date(Date.now() - 86400000 * 2).toISOString().split('T')[0],
    totalAmount: 9250,
    scannedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    items: [
      {
        productName: 'Tata Salt Vaccum Evaporated (1kg)',
        matchedProductId: 'prod-3',
        isNewProduct: false,
        category: 'Staples & Spices',
        packSize: 25,
        isPackSizeLocked: true,
        cartonQty: 10,
        pieceQty: 0,
        rate: 550,
        rateType: 'carton',
        totalAmount: 5500,
        confidence: 'high',
        salePriceCarton: 680,
        salePricePiece: 28,
      },
      {
        productName: "Frooti Fresh 'N' Juicy Mango (160ml)",
        matchedProductId: 'prod-5',
        isNewProduct: false,
        category: 'Beverages',
        packSize: 30,
        isPackSizeLocked: true,
        cartonQty: 15,
        pieceQty: 0,
        rate: 250,
        rateType: 'carton',
        totalAmount: 3750,
        confidence: 'high',
        salePriceCarton: 290,
        salePricePiece: 10,
      },
    ],
  },
];

export function getStoredPurchases(): SupplierPurchase[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PURCHASES);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const isManualDemo = localStorage.getItem(STORAGE_KEYS.MANUAL_DEMO_FLAG) === 'true';
    if (!isManualDemo) {
      const cleaned = parsed.filter((p: SupplierPurchase) => p && !DEMO_PURCHASE_IDS.has(p.id));
      if (cleaned.length !== parsed.length) {
        localStorage.setItem(STORAGE_KEYS.PURCHASES, JSON.stringify(cleaned));
      }
      return cleaned;
    }
    return parsed;
  } catch {
    return [];
  }
}

export function saveStoredPurchases(purchases: SupplierPurchase[]): void {
  localStorage.setItem(STORAGE_KEYS.PURCHASES, JSON.stringify(purchases));
}

export const INITIAL_EXPENSES: Expense[] = [
  {
    id: 'exp-1',
    title: 'Morning Tea & Samosa for Staff',
    amount: 140,
    category: 'tea_snacks',
    paymentMethod: 'cash',
    notes: 'Chai + 4 Samosa for godown helpers',
    date: new Date(Date.now() - 3600000 * 3).toISOString(), // Today
    createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
  },
  {
    id: 'exp-2',
    title: 'Tempo / Rickshaw Godown Freight',
    amount: 350,
    category: 'transport',
    paymentMethod: 'cash',
    notes: 'Transport for Parle-G & Maggi cartons from Mandi depot',
    date: new Date(Date.now() - 3600000 * 5).toISOString(), // Today
    createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
  },
  {
    id: 'exp-3',
    title: 'Daily Hamali / Unloading Wages',
    amount: 500,
    category: 'wages',
    paymentMethod: 'upi',
    notes: 'Loading & unloading 50 cartons',
    date: new Date(Date.now() - 86400000 * 1).toISOString(), // Yesterday
    createdAt: new Date(Date.now() - 86400000 * 1).toISOString(),
  },
  {
    id: 'exp-4',
    title: 'Plastic carry bags & tape roll',
    amount: 220,
    category: 'packaging',
    paymentMethod: 'cash',
    notes: 'Packing tape and packing bags',
    date: new Date(Date.now() - 86400000 * 3).toISOString(), // 3 days ago
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
  },
  {
    id: 'exp-5',
    title: 'Shop Electricity Bill',
    amount: 1850,
    category: 'electricity',
    paymentMethod: 'upi',
    notes: 'Monthly power bill for cooler & deep freezer',
    date: new Date(Date.now() - 86400000 * 25).toISOString(), // Last month
    createdAt: new Date(Date.now() - 86400000 * 25).toISOString(),
  },
  {
    id: 'exp-6',
    title: 'Mandi Godown Helper Monthly Advance',
    amount: 4000,
    category: 'wages',
    paymentMethod: 'cash',
    notes: 'Staff salary advance',
    date: new Date(Date.now() - 86400000 * 50).toISOString(), // ~2 months ago
    createdAt: new Date(Date.now() - 86400000 * 50).toISOString(),
  },
];

export const INITIAL_PRESETS: BillingPreset[] = [
  {
    id: 'preset-namkeen-mix-1',
    name: '1 Box Mix Namkeen (1-1 Ladi)',
    mode: 'random_mix',
    categoryFilter: 'all',
    randomItemCount: 12,
    pieceQtyPerItem: 1,
    createdAt: '2026-11-01T10:00:00.000Z',
  },
];

export function getStoredBillingPresets(): BillingPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PRESETS);
    if (!raw) {
      return INITIAL_PRESETS;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return INITIAL_PRESETS;
    return parsed;
  } catch {
    return INITIAL_PRESETS;
  }
}

export function saveStoredBillingPresets(presets: BillingPreset[]): void {
  localStorage.setItem(STORAGE_KEYS.PRESETS, JSON.stringify(presets));
}

export function getStoredCustomers(): CustomerRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CUSTOMERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredCustomers(customers: CustomerRecord[]): void {
  localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(customers));
}

/**
 * Automatically saves or updates a customer in the background customer database
 * whenever a bill, payment, or customer profile is saved, matching space-insensitively.
 */
export function upsertCustomerInStorage(
  name?: string,
  phone?: string,
  address?: string,
  notes?: string,
  originalName?: string
): CustomerRecord[] {
  const cleanName = (name || '').trim();
  const normKey = cleanName.toLowerCase().replace(/\s+/g, '');
  const origNormKey = (originalName || '').trim().toLowerCase().replace(/\s+/g, '');
  const current = getStoredCustomers();
  if (!normKey || normKey === 'cashcustomer' || normKey === 'cash') {
    return current;
  }

  const nowIso = new Date().toISOString();
  const cleanPhone = phone !== undefined ? phone.trim() || undefined : undefined;
  const cleanAddress = address !== undefined ? address.trim() || undefined : undefined;
  const cleanNotes = notes !== undefined ? notes.trim() || undefined : undefined;
  let found = false;

  const updated = current.map((c) => {
    const cNorm = (c.name || '').toLowerCase().replace(/\s+/g, '');
    if (cNorm === normKey || (origNormKey && cNorm === origNormKey)) {
      found = true;
      return {
        ...c,
        name: origNormKey ? cleanName : cleanName.length >= c.name.length ? cleanName : c.name,
        phone: cleanPhone !== undefined ? cleanPhone : c.phone,
        address: cleanAddress !== undefined ? cleanAddress : c.address,
        notes: cleanNotes !== undefined ? cleanNotes : c.notes,
        updatedAt: nowIso,
      };
    }
    return c;
  });

  if (!found) {
    updated.unshift({
      id: `cust-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: cleanName,
      phone: cleanPhone,
      address: cleanAddress,
      notes: cleanNotes,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  saveStoredCustomers(updated);
  return updated;
}

export function getStoredExpenses(): Expense[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.EXPENSES);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const isManualDemo = localStorage.getItem(STORAGE_KEYS.MANUAL_DEMO_FLAG) === 'true';
    if (!isManualDemo) {
      const cleaned = parsed.filter((e: Expense) => e && !DEMO_EXPENSE_IDS.has(e.id));
      if (cleaned.length !== parsed.length) {
        localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(cleaned));
      }
      return cleaned;
    }
    return parsed;
  } catch {
    return [];
  }
}

export function saveStoredExpenses(expenses: Expense[]): void {
  localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(expenses));
}

export function getStoredPaymentTransfers(): PaymentTransferRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PAYMENT_TRANSFERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredPaymentTransfers(transfers: PaymentTransferRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.PAYMENT_TRANSFERS, JSON.stringify(transfers));
  } catch {
    // Ignore quota failure
  }
}

export function getStoredActivityHistory(): ActivityHistoryRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ACTIVITY_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredActivityHistory(records: ActivityHistoryRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ACTIVITY_HISTORY, JSON.stringify(records));
  } catch {
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVITY_HISTORY, JSON.stringify(records.slice(0, 400)));
    } catch {
      // Ignore quota failure
    }
  }
}

/**
 * Calculates net Cash adjustment from custom contra balance transfers (UPI <-> Cash).
 * Positive value means net transfer INTO Cash (from UPI); negative means net transfer INTO UPI (from Cash).
 * Note: 'payment_switch' records already update the underlying bill/payment paymentMethod directly,
 * so only 'balance_contra' records apply an additional contra offset.
 */
export function getNetContraCashDelta(
  transfers: PaymentTransferRecord[],
  filterFn?: (t: PaymentTransferRecord) => boolean
): number {
  if (!Array.isArray(transfers) || transfers.length === 0) return 0;
  let delta = 0;
  for (const t of transfers) {
    if (!t || t.kind !== 'balance_contra') continue;
    if (filterFn && !filterFn(t)) continue;
    if (t.fromMode === 'upi' && t.toMode === 'cash') {
      delta += Number(t.amount) || 0;
    } else if (t.fromMode === 'cash' && t.toMode === 'upi') {
      delta -= Number(t.amount) || 0;
    }
  }
  return delta;
}

/**
 * Resets storage back to initial realistic demo data (only when explicitly requested by user)
 */
export function resetAppToDemoData(): void {
  localStorage.setItem(STORAGE_KEYS.MANUAL_DEMO_FLAG, 'true');
  localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(INITIAL_PRODUCTS));
  localStorage.setItem(STORAGE_KEYS.BILLS, JSON.stringify(INITIAL_BILLS));
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(DEFAULT_SETTINGS));
  localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(INITIAL_EXPENSES));
  localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify([]));
  localStorage.setItem(STORAGE_KEYS.PURCHASES, JSON.stringify(INITIAL_PURCHASES));
  localStorage.setItem(STORAGE_KEYS.PRESETS, JSON.stringify(INITIAL_PRESETS));
  localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify([]));
  localStorage.setItem(STORAGE_KEYS.PAYMENT_TRANSFERS, JSON.stringify([]));
}

export interface AppBackupPayload {
  appName: string;
  backupType: 'full' | 'bills_only';
  version: string;
  exportedAt: string;
  settings?: ShopSettings;
  products?: Product[];
  bills?: Bill[];
  purchases?: SupplierPurchase[];
  expenses?: Expense[];
  movements?: StockMovement[];
}

export function createBackupPayload(
  data: {
    settings: ShopSettings;
    products: Product[];
    bills: Bill[];
    purchases: SupplierPurchase[];
    expenses: Expense[];
    movements: StockMovement[];
  },
  backupType: 'full' | 'bills_only' = 'full'
): AppBackupPayload {
  if (backupType === 'bills_only') {
    return {
      appName: 'Dukan Vyapaar',
      backupType: 'bills_only',
      version: '1.0',
      exportedAt: new Date().toISOString(),
      bills: data.bills || [],
      purchases: data.purchases || [],
    };
  }

  return {
    appName: 'Dukan Vyapaar',
    backupType: 'full',
    version: '1.0',
    exportedAt: new Date().toISOString(),
    settings: data.settings,
    products: data.products || [],
    bills: data.bills || [],
    purchases: data.purchases || [],
    expenses: data.expenses || [],
    movements: data.movements || [],
  };
}

export function parseAndValidateBackupJson(rawText: string): AppBackupPayload {
  if (!rawText || !rawText.trim()) {
    throw new Error('Backup file is empty.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file format. Please select a valid .json backup file.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup file does not contain a valid backup object.');
  }

  const hasProducts = Array.isArray(parsed.products);
  const hasBills = Array.isArray(parsed.bills);
  const hasPurchases = Array.isArray(parsed.purchases);
  const hasExpenses = Array.isArray(parsed.expenses);
  const hasMovements = Array.isArray(parsed.movements);

  if (
    !hasProducts &&
    !hasBills &&
    !hasPurchases &&
    !hasExpenses &&
    !hasMovements
  ) {
    throw new Error(
      'This JSON file does not contain any Dukan Vyapaar data (products, bills, purchases, or expenses).'
    );
  }

  const inferredType: 'full' | 'bills_only' =
    parsed.backupType === 'bills_only' || (!hasProducts && (hasBills || hasPurchases))
      ? 'bills_only'
      : 'full';

  return {
    appName: parsed.appName || 'Dukan Vyapaar',
    backupType: inferredType,
    version: String(parsed.version || '1.0'),
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    settings:
      parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : undefined,
    products: hasProducts ? parsed.products : undefined,
    bills: hasBills ? parsed.bills : undefined,
    purchases: hasPurchases ? parsed.purchases : undefined,
    expenses: hasExpenses ? parsed.expenses : undefined,
    movements: hasMovements ? parsed.movements : undefined,
  };
}


