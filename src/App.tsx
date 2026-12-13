/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ActivityHistoryRecord,
  Bill,
  Expense,
  PaymentRecord,
  PaymentTransferRecord,
  Product,
  ShopSettings,
  StockMovement,
  SupplierPurchase,
} from './types';
import {
  AppBackupPayload,
  getStoredActivityHistory,
  getStoredBills,
  getStoredExpenses,
  getStoredMovements,
  getStoredPaymentTransfers,
  getStoredProducts,
  getStoredPurchases,
  getStoredSettings,
  loadAllProductImagesFromIDB,
  resetAppToDemoData,
  saveStoredActivityHistory,
  saveStoredBills,
  saveStoredExpenses,
  saveStoredMovements,
  saveStoredPaymentTransfers,
  saveStoredProducts,
  saveStoredPurchases,
  saveStoredSettings,
  upsertCustomerInStorage,
} from './utils/storage';
import { getProductImages, recompressDataUrl } from './utils/imageUtils';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { MobileHeader } from './components/layout/MobileHeader';
import { BottomNavigation, TabKey } from './components/layout/BottomNavigation';
import { DashboardScreen } from './components/home/DashboardScreen';
import { BillingScreen } from './components/billing/BillingScreen';
import { InventoryScreen } from './components/inventory/InventoryScreen';
import { ScanBillScreen } from './components/scan/ScanBillScreen';
import { ReportsScreen } from './components/reports/ReportsScreen';
import { ProductFormModal } from './components/inventory/ProductFormModal';
import { ProductDetailModal } from './components/inventory/ProductDetailModal';
import { BillSuccessModal } from './components/billing/BillSuccessModal';
import { EditBillModal } from './components/billing/EditBillModal';
import { ExpenseModal } from './components/expenses/ExpenseModal';
import { MenuScreen } from './components/menu/MenuScreen';
import { ProfileScreen } from './components/menu/ProfileScreen';
import { LedgerScreen } from './components/menu/LedgerScreen';
import { HistoryScreen } from './components/menu/HistoryScreen';
import { ApkDownloadScreen } from './components/menu/ApkDownloadScreen';
import { ToastProvider, showToast } from './components/common/ToastProvider';
import { AppErrorBoundary } from './components/common/AppErrorBoundary';
import { decomposePieces, isLowStock } from './utils/stockLogic';
import { generateUniqueId } from './utils/idGenerator';
import { useBackHandler, useGlobalHapticAndBackNavigation } from './utils/hapticAndBack';
import { StockAuditAdjustmentItem } from './components/inventory/StockAuditModal';
import { MergeGroupPayload } from './components/inventory/MergeProductsModal';

export default function App() {
  // Persistence state
  const [products, setProducts] = useState<Product[]>(() => getStoredProducts());
  const [bills, setBills] = useState<Bill[]>(() => getStoredBills());
  const [movements, setMovements] = useState<StockMovement[]>(() => getStoredMovements());
  const [purchases, setPurchases] = useState<SupplierPurchase[]>(() => getStoredPurchases());
  const [settings, setSettings] = useState<ShopSettings>(() => getStoredSettings());
  const [expenses, setExpenses] = useState<Expense[]>(() => getStoredExpenses());
  const [paymentTransfers, setPaymentTransfers] = useState<PaymentTransferRecord[]>(() =>
    getStoredPaymentTransfers()
  );
  const [activityHistory, setActivityHistory] = useState<ActivityHistoryRecord[]>(() =>
    getStoredActivityHistory()
  );

  const logActivity = (
    entry: Omit<ActivityHistoryRecord, 'id' | 'timestamp'> & { timestamp?: string }
  ) => {
    const newRecord: ActivityHistoryRecord = {
      ...entry,
      id: generateUniqueId('act'),
      timestamp: entry.timestamp || new Date().toISOString(),
    };
    setActivityHistory((prev) => {
      const updated = [newRecord, ...prev];
      saveStoredActivityHistory(updated);
      return updated;
    });
  };

  // UI State
  const [currentTab, setCurrentTab] = useState<TabKey>('home');
  const [activeFullPage, setActiveFullPage] = useState<
    'menu' | 'profile' | 'ledger' | 'history' | 'apk' | null
  >(null);
  const [initialReportSubTab, setInitialReportSubTab] = useState<
    'sales' | 'graphs' | 'daily' | 'expenses' | 'profit' | 'udhar' | 'stock' | 'collections'
  >('daily');
  const [lang, setLang] = useState<'hi' | 'en'>(() => {
    const saved = localStorage.getItem('app_lang');
    return saved === 'hi' || saved === 'en' ? saved : 'en';
  });
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('app_dark_mode');
    return saved === 'true';
  });
  const [isDesktopFrame, setIsDesktopFrame] = useState<boolean>(false);

  // Sync dark mode class on html root and localStorage
  useEffect(() => {
    localStorage.setItem('app_dark_mode', String(isDarkMode));
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Sync language to localStorage
  useEffect(() => {
    localStorage.setItem('app_lang', lang);
  }, [lang]);

  // Auto-hide Top Header & Bottom Navigation on scroll with hysteresis & cooldown (no blinking)
  const [areBarsHidden, setAreBarsHidden] = useState(false);
  const areBarsHiddenRef = useRef(false);
  const lastScrollYRef = useRef(0);
  const accumulatedDeltaRef = useRef(0);
  const lastToggleTimestampRef = useRef(0);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Reset bars visibility when switching tabs or full pages
  useEffect(() => {
    areBarsHiddenRef.current = false;
    setAreBarsHidden(false);
    lastScrollYRef.current = 0;
    accumulatedDeltaRef.current = 0;
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [currentTab, activeFullPage]);

  useEffect(() => {
    let rafId: number | null = null;

    const updateScrollState = () => {
      rafId = null;
      const containerY = isDesktopFrame && scrollContainerRef.current
        ? scrollContainerRef.current.scrollTop
        : 0;
      const winY = window.scrollY || document.documentElement.scrollTop || 0;
      const currentY = Math.max(0, winY, containerY);

      const prevY = lastScrollYRef.current;
      const stepDelta = currentY - prevY;
      lastScrollYRef.current = currentY;

      // Ignore sub-pixel / tiny scroll jitter
      if (Math.abs(stepDelta) < 2) return;

      const now = performance.now();

      // Always show bars when near the top of the page
      if (currentY <= 24) {
        accumulatedDeltaRef.current = 0;
        if (areBarsHiddenRef.current) {
          areBarsHiddenRef.current = false;
          lastToggleTimestampRef.current = now;
          setAreBarsHidden(false);
        }
        return;
      }

      // Accumulate scroll distance in the same direction; reset when direction reverses
      if (
        (stepDelta > 0 && accumulatedDeltaRef.current < 0) ||
        (stepDelta < 0 && accumulatedDeltaRef.current > 0)
      ) {
        accumulatedDeltaRef.current = 0;
      }
      accumulatedDeltaRef.current += stepDelta;

      // Cooldown lock so bars never flicker/blink during a transition animation
      if (now - lastToggleTimestampRef.current < 280) {
        return;
      }

      // Hide bars after scrolling down at least 32px deliberately
      if (accumulatedDeltaRef.current > 32 && currentY > 55 && !areBarsHiddenRef.current) {
        areBarsHiddenRef.current = true;
        accumulatedDeltaRef.current = 0;
        lastToggleTimestampRef.current = now;
        setAreBarsHidden(true);
      }
      // Show bars after scrolling up at least 28px deliberately
      else if (accumulatedDeltaRef.current < -28 && areBarsHiddenRef.current) {
        areBarsHiddenRef.current = false;
        accumulatedDeltaRef.current = 0;
        lastToggleTimestampRef.current = now;
        setAreBarsHidden(false);
      }
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateScrollState);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    const containerEl = scrollContainerRef.current;
    if (containerEl) {
      containerEl.addEventListener('scroll', onScroll, { passive: true });
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('scroll', onScroll);
      if (containerEl) {
        containerEl.removeEventListener('scroll', onScroll);
      }
    };
  }, [isDesktopFrame]);

  const toggleDarkMode = () => {
    const next = !isDarkMode;
    setIsDarkMode(next);
    showToast({
      type: 'info',
      title: next
        ? lang === 'hi'
          ? 'डार्क मोड ऑन हो गया'
          : 'Dark Mode Enabled'
        : lang === 'hi'
        ? 'लाइट मोड ऑन हो गया'
        : 'Light Mode Enabled',
      duration: 2000,
    });
  };

  // Modals
  const [isProductFormOpen, setIsProductFormOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);
  const [selectedProductForDetail, setSelectedProductForDetail] = useState<Product | null>(null);
  const [openDetailWithAddStock, setOpenDetailWithAddStock] = useState<boolean>(false);
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [latestBill, setLatestBill] = useState<Bill | null>(null);
  const [billToEdit, setBillToEdit] = useState<Bill | null>(null);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);

  // Global mild haptic touch vibration & step-by-step mobile back button / edge-swipe navigation
  useGlobalHapticAndBackNavigation(() => {
    showToast({
      type: 'info',
      title:
        lang === 'hi'
          ? 'बाहर निकलने के लिए दोबारा बैक करें'
          : 'Swipe / Press back again to exit',
      duration: 1800,
    });
  });

  // Register top-level modals, full-page views, and tabs in LIFO priority order for Back navigation
  useBackHandler(
    Boolean(billToEdit),
    () => setBillToEdit(null),
    105
  );
  useBackHandler(
    isSuccessModalOpen,
    () => setIsSuccessModalOpen(false),
    100
  );
  useBackHandler(
    isProductFormOpen,
    () => {
      setIsProductFormOpen(false);
      setProductToEdit(null);
    },
    100
  );
  useBackHandler(
    isExpenseModalOpen,
    () => setIsExpenseModalOpen(false),
    100
  );
  useBackHandler(
    Boolean(selectedProductForDetail),
    () => {
      setSelectedProductForDetail(null);
      setOpenDetailWithAddStock(false);
    },
    80
  );
  useBackHandler(
    activeFullPage !== null && activeFullPage !== 'menu',
    () => setActiveFullPage('menu'),
    45
  );
  useBackHandler(
    activeFullPage === 'menu',
    () => setActiveFullPage(null),
    40
  );
  useBackHandler(
    activeFullPage === null && currentTab !== 'home',
    () => setCurrentTab('home'),
    20
  );

  const isOnline = useOnlineStatus();

  // Hydrate full carousel images from IndexedDB and auto-compact any legacy oversized base64 images on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const idbMap = await loadAllProductImagesFromIDB();
        if (cancelled) return;

        let changed = false;
        const compacted: Product[] = [];

        for (const p of products) {
          const idbImgs = idbMap[p.id] || [];
          const localImgs = getProductImages(p);
          const mergedImgs = idbImgs.length >= localImgs.length ? idbImgs : localImgs;

          if (mergedImgs.length === 0) {
            compacted.push(p);
            continue;
          }

          const slimImgs: string[] = [];
          for (const rawUrl of mergedImgs) {
            if (rawUrl && rawUrl.startsWith('data:image/') && rawUrl.length > 45000) {
              const smaller = await recompressDataUrl(rawUrl);
              if (smaller.length < rawUrl.length) {
                changed = true;
              }
              slimImgs.push(smaller);
            } else {
              slimImgs.push(rawUrl);
            }
          }

          if (
            slimImgs.length !== localImgs.length ||
            p.image !== slimImgs[0] ||
            !Array.isArray(p.images)
          ) {
            changed = true;
          }

          compacted.push({
            ...p,
            image: slimImgs[0],
            images: slimImgs,
          });
        }

        if (changed && !cancelled) {
          setProducts(compacted);
          saveStoredProducts(compacted);
        }
      } catch {
        // Ignore background compaction error
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-sync state to LocalStorage safely
  useEffect(() => {
    try {
      saveStoredProducts(products);
    } catch (e: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'स्टॉक सेव करने में त्रुटि' : 'Failed to Save Inventory',
        message: e?.message || 'LocalStorage error',
      });
    }
  }, [products, lang]);

  useEffect(() => {
    try {
      saveStoredBills(bills);
    } catch (e: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'बिल सेव करने में त्रुटि' : 'Failed to Save Bills',
        message: e?.message || 'LocalStorage error',
      });
    }
  }, [bills, lang]);

  useEffect(() => {
    try {
      saveStoredMovements(movements);
    } catch {
      // Non-critical history log
    }
  }, [movements]);

  useEffect(() => {
    try {
      saveStoredPurchases(purchases);
    } catch (e: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'खरीद बिल सेव करने में त्रुटि' : 'Failed to Save Purchase History',
        message: e?.message || 'LocalStorage error',
      });
    }
  }, [purchases, lang]);

  useEffect(() => {
    try {
      saveStoredSettings(settings);
    } catch {
      // Non-critical
    }
  }, [settings]);

  useEffect(() => {
    try {
      saveStoredExpenses(expenses);
    } catch (e: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'खर्च सेव करने में त्रुटि' : 'Failed to Save Expenses',
        message: e?.message || 'LocalStorage error',
      });
    }
  }, [expenses, lang]);

  useEffect(() => {
    try {
      saveStoredPaymentTransfers(paymentTransfers);
    } catch {
      // Non-critical transfer log
    }
  }, [paymentTransfers]);

  const handleSaveExpense = (newExpense: Expense) => {
    try {
      if (!newExpense.title?.trim() || Number(newExpense.amount) <= 0) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'खर्च सेव नहीं हुआ' : 'Could Not Save Expense',
          message:
            lang === 'hi'
              ? 'कृपया खर्च का नाम और सही राशि (₹0 से अधिक) दर्ज करें।'
              : 'Please enter a valid expense title and amount greater than ₹0.',
        });
        return;
      }
      setExpenses((prev) => {
        const updated = [newExpense, ...prev];
        saveStoredExpenses(updated);
        return updated;
      });
      logActivity({
        category: 'expense',
        actionType: 'expense_added',
        title: `Shop Expense Recorded: ${newExpense.title}`,
        titleHi: `दुकान खर्च जोड़ा गया: ${newExpense.title}`,
        description: `Category: ${newExpense.category.toUpperCase()}${
          newExpense.notes ? ` • ${newExpense.notes}` : ''
        }`,
        descriptionHi: `कैटेगरी: ${newExpense.category.toUpperCase()}${
          newExpense.notes ? ` • ${newExpense.notes}` : ''
        }`,
        amount: newExpense.amount,
        paymentMethod: newExpense.paymentMethod,
        referenceId: newExpense.id,
        timestamp: newExpense.createdAt || newExpense.date,
      });
      setIsExpenseModalOpen(false);
      showToast({
        type: 'success',
        title: lang === 'hi' ? 'खर्च जोड़ा गया' : 'Expense Recorded',
        message: `${newExpense.title} • ₹${newExpense.amount.toLocaleString('en-IN')}`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'खर्च जोड़ने में एरर' : 'Failed to Add Expense',
        message: err?.message || 'Unexpected error while saving expense',
      });
    }
  };

  const handleDeleteExpense = (expenseId: string) => {
    try {
      const target = expenses.find((e) => e.id === expenseId);
      setExpenses((prev) => {
        const updated = prev.filter((e) => e.id !== expenseId);
        saveStoredExpenses(updated);
        return updated;
      });
      if (target) {
        logActivity({
          category: 'expense',
          actionType: 'expense_deleted',
          title: `Expense Deleted: ${target.title}`,
          titleHi: `खर्च हटाया गया: ${target.title}`,
          description: `Removed expense of ₹${target.amount.toLocaleString('en-IN')}`,
          descriptionHi: `₹${target.amount.toLocaleString('en-IN')} का खर्च रिकॉर्ड डिलीट किया गया`,
          amount: target.amount,
          paymentMethod: target.paymentMethod,
          referenceId: target.id,
        });
      }
      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'खर्च हटाया गया' : 'Expense Deleted',
        message: target
          ? `${target.title} (₹${target.amount.toLocaleString('en-IN')})`
          : lang === 'hi'
          ? 'खर्च रिकॉर्ड डिलीट कर दिया गया।'
          : 'Expense entry removed successfully.',
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'खर्च डिलीट नहीं हुआ' : 'Failed to Delete Expense',
        message: err?.message || 'Unexpected error while deleting expense',
      });
    }
  };

  // Handle Save Bill & Stock Deduction
  const handleSaveBill = (newBill: Bill) => {
    try {
      if (!newBill.items || newBill.items.length === 0) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'बिल खाली है!' : 'Cannot Save Empty Bill',
          message:
            lang === 'hi'
              ? 'कृपया बिल बनाने के लिए कम से कम 1 आइटम या राशि जोड़ें।'
              : 'Please add at least 1 item or bill amount before saving.',
        });
        return;
      }

      const skipStockDeduction = Boolean(newBill.noStockDeduction || newBill.isOldPadBill);

      // 1. Deduct Stock for all bill items ONLY if it is NOT an Old Pad Bill
      if (!skipStockDeduction) {
        let updatedProducts = [...products];
        const newMovements: StockMovement[] = [];

        newBill.items.forEach((item) => {
          const freeLadi = item.freePieceQty || 0;
          const piecesSold = item.cartonQty * item.packSize + item.pieceQty + freeLadi;

          updatedProducts = updatedProducts.map((p) => {
            if (p.id === item.productId) {
              const newTotalPieces = Math.max(0, p.totalPieces - piecesSold);
              newMovements.push({
                id: generateUniqueId(`mov-${item.productId}`),
                productId: p.id,
                productName: p.name,
                type: 'sale',
                cartonQty: item.cartonQty,
                pieceQty: item.pieceQty + freeLadi,
                totalPiecesDelta: -piecesSold,
                remainingTotalPieces: newTotalPieces,
                referenceId: newBill.billNumber,
                notes:
                  freeLadi > 0
                    ? `Scheme: +${freeLadi} Ladi Free (Billed: ${item.cartonQty} Box, ${item.pieceQty} Ladi)`
                    : undefined,
                timestamp: newBill.createdAt,
              });
              return {
                ...p,
                totalPieces: newTotalPieces,
                updatedAt: new Date().toISOString(),
              };
            }
            return p;
          });
        });

        // Deduct whole-cart scheme free ladi if a free product was chosen
        const cartFreeQty = newBill.cartSchemeFreeQty || 0;
        if (cartFreeQty > 0 && newBill.cartSchemeFreeProductId) {
          updatedProducts = updatedProducts.map((p) => {
            if (p.id === newBill.cartSchemeFreeProductId) {
              const newTotalPieces = Math.max(0, p.totalPieces - cartFreeQty);
              newMovements.push({
                id: generateUniqueId(`mov-scheme-${p.id}`),
                productId: p.id,
                productName: p.name,
                type: 'sale',
                cartonQty: 0,
                pieceQty: cartFreeQty,
                totalPiecesDelta: -cartFreeQty,
                remainingTotalPieces: newTotalPieces,
                referenceId: newBill.billNumber,
                notes: `Cart Scheme Free: +${cartFreeQty} Ladi FREE`,
                timestamp: newBill.createdAt,
              });
              return {
                ...p,
                totalPieces: newTotalPieces,
                updatedAt: new Date().toISOString(),
              };
            }
            return p;
          });
        }

        // Deduct Mix Box scheme free ladi if any mix box has free ladi
        if (newBill.mixBoxes && newBill.mixBoxes.length > 0) {
          newBill.mixBoxes.forEach((box) => {
            const boxFreeQty = box.freeLadiQty || 0;
            const freeProdId = box.freeProductId || box.items[0]?.productId;
            if (boxFreeQty > 0 && freeProdId) {
              updatedProducts = updatedProducts.map((p) => {
                if (p.id === freeProdId) {
                  const newTotalPieces = Math.max(0, p.totalPieces - boxFreeQty);
                  newMovements.push({
                    id: generateUniqueId(`mov-mixbox-${p.id}`),
                    productId: p.id,
                    productName: p.name,
                    type: 'sale',
                    cartonQty: 0,
                    pieceQty: boxFreeQty,
                    totalPiecesDelta: -boxFreeQty,
                    remainingTotalPieces: newTotalPieces,
                    referenceId: newBill.billNumber,
                    notes: `Mix Box (${box.boxName}) Scheme Free: +${boxFreeQty} Ladi FREE`,
                    timestamp: newBill.createdAt,
                  });
                  return {
                    ...p,
                    totalPieces: newTotalPieces,
                    updatedAt: new Date().toISOString(),
                  };
                }
                return p;
              });
            }
          });
        }

        setProducts(updatedProducts);
        setMovements([...newMovements, ...movements]);
      }

      // Automatically add or update customer in the persistent customer database (including address)
      upsertCustomerInStorage(
        newBill.customerName,
        newBill.customerPhone,
        newBill.customerAddress
      );

      setBills([newBill, ...bills]);
      setLatestBill(newBill);

      const billTotalLadi = newBill.items.reduce((s, it) => s + (it.totalPieces || 0), 0);
      const itemSummary = newBill.items
        .slice(0, 5)
        .map(
          (it) =>
            `${it.productName} (${it.cartonQty > 0 ? `${it.cartonQty} Box ` : ''}${it.pieceQty} Ladi)`
        )
        .join(', ');

      logActivity({
        category: 'billing',
        actionType: 'bill_created',
        title: `${newBill.isOldPadBill ? 'Old Pad Udhar Bill' : 'New Sale Bill'} #${newBill.billNumber}`,
        titleHi: `${newBill.isOldPadBill ? 'पैड उधार बिल' : 'नया बिक्री बिल'} #${newBill.billNumber}`,
        description: `Customer: ${newBill.customerName || 'Cash Customer'}${
          newBill.customerAddress ? ` (${newBill.customerAddress})` : ''
        } • ${newBill.items.length} items (${billTotalLadi} Ladi)`,
        descriptionHi: `ग्राहक: ${newBill.customerName || 'Cash Customer'}${
          newBill.customerAddress ? ` (${newBill.customerAddress})` : ''
        } • ${newBill.items.length} आइटम (${billTotalLadi} लड़ी)`,
        amount: newBill.totalAmount,
        paymentMethod: newBill.paymentMethod,
        referenceId: newBill.id,
        referenceNumber: newBill.billNumber,
        customerName: newBill.customerName,
        details: itemSummary ? [itemSummary] : undefined,
        timestamp: newBill.createdAt,
      });

      showToast({
        type: 'success',
        title: skipStockDeduction
          ? lang === 'hi'
            ? `पैड उधार बिल #${newBill.billNumber} सेव हो गया! (स्टॉक नहीं कटा)`
            : `Pad Udhar Bill #${newBill.billNumber} Saved! (No Stock Cut)`
          : lang === 'hi'
          ? `बिल #${newBill.billNumber} सेव हो गया!`
          : `Bill #${newBill.billNumber} Saved!`,
        message:
          lang === 'hi'
            ? `${newBill.customerName || 'Cash Customer'} • ₹${newBill.totalAmount.toLocaleString('en-IN')}${
                skipStockDeduction ? ' • सिर्फ पेमेंट ट्रैक होगी' : ` (${newBill.items.length} आइटम)`
              }`
            : `${newBill.customerName || 'Cash Customer'} • ₹${newBill.totalAmount.toLocaleString('en-IN')}${
                skipStockDeduction ? ' • Payment tracking only' : ` (${newBill.items.length} items)`
              }`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'बिल सेव करने में समस्या' : 'Failed to Save Bill',
        message: err?.message || 'Error while saving bill and updating stock',
      });
    }
  };

  // Handle Supplier Purchase (from Camera OCR or Manual)
  const handleConfirmPurchase = (purchase: SupplierPurchase, updatedProductsList: Product[]) => {
    try {
      const newMovements: StockMovement[] = [];

      purchase.items.forEach((item) => {
        const piecesAdded = item.cartonQty * item.packSize + item.pieceQty;
        const targetProd = updatedProductsList.find((p) => p.name === item.productName);

        if (targetProd) {
          newMovements.push({
            id: generateUniqueId(`mov-${targetProd.id}`),
            productId: targetProd.id,
            productName: targetProd.name,
            type: 'purchase',
            cartonQty: item.cartonQty,
            pieceQty: item.pieceQty,
            totalPiecesDelta: piecesAdded,
            remainingTotalPieces: targetProd.totalPieces,
            referenceId: purchase.invoiceNumber,
            notes: `Supplier: ${purchase.supplierName}`,
            timestamp: purchase.scannedAt,
          });
        }
      });

      setProducts(updatedProductsList);
      setPurchases([purchase, ...purchases]);
      setMovements([...newMovements, ...movements]);

      const totalBoxes = purchase.items.reduce((s, it) => s + (Number(it.cartonQty) || 0), 0);
      showToast({
        type: 'success',
        title:
          lang === 'hi'
            ? 'सप्लायर बिल व स्टॉक जुड़ गया!'
            : 'Purchase Bill & Stock Added!',
        message:
          lang === 'hi'
            ? `बिल #${purchase.invoiceNumber} (${purchase.supplierName}) • +${totalBoxes} बॉक्स (₹${purchase.totalAmount.toLocaleString('en-IN')})`
            : `Bill #${purchase.invoiceNumber} (${purchase.supplierName}) • +${totalBoxes} Boxes (₹${purchase.totalAmount.toLocaleString('en-IN')})`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'स्टॉक जोड़ने में समस्या' : 'Failed to Add Purchase Stock',
        message: err?.message || 'Error saving supplier purchase bill',
      });
    }
  };

  // Delete Supplier Purchase Bill & Revert Added Stock from Inventory
  const handleDeletePurchase = (purchaseId: string) => {
    try {
      const purchaseToDelete = purchases.find((p) => p.id === purchaseId);
      if (!purchaseToDelete) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'बिल नहीं मिला' : 'Purchase Bill Not Found',
          message: lang === 'hi' ? 'यह खरीद बिल पहले ही हटाया जा चुका है।' : 'This purchase record no longer exists.',
        });
        return;
      }

      let updatedProducts = [...products];
      const newMovements: StockMovement[] = [];

      purchaseToDelete.items.forEach((item) => {
        const piecesToDeduct = item.cartonQty * item.packSize + item.pieceQty;
        updatedProducts = updatedProducts.map((p) => {
          const isMatch =
            (item.matchedProductId && p.id === item.matchedProductId) ||
            p.name.trim().toLowerCase() === item.productName.trim().toLowerCase();
          if (isMatch) {
            const nextTotal = Math.max(0, p.totalPieces - piecesToDeduct);
            newMovements.push({
              id: generateUniqueId(`mov-${p.id}`),
              productId: p.id,
              productName: p.name,
              type: 'adjustment',
              cartonQty: item.cartonQty,
              pieceQty: item.pieceQty,
              totalPiecesDelta: -piecesToDeduct,
              remainingTotalPieces: nextTotal,
              referenceId: purchaseToDelete.invoiceNumber,
              notes: `Purchase Bill Deleted: ${purchaseToDelete.invoiceNumber} (${purchaseToDelete.supplierName})`,
              timestamp: new Date().toISOString(),
            });
            return {
              ...p,
              totalPieces: nextTotal,
              updatedAt: new Date().toISOString(),
            };
          }
          return p;
        });
      });

      const updatedPurchases = purchases.filter((p) => p.id !== purchaseId);
      const updatedMovements = [...newMovements, ...movements];

      setProducts(updatedProducts);
      setPurchases(updatedPurchases);
      setMovements(updatedMovements);

      saveStoredProducts(updatedProducts);
      saveStoredPurchases(updatedPurchases);
      saveStoredMovements(updatedMovements);

      showToast({
        type: 'warning',
        title:
          lang === 'hi'
            ? `खरीद बिल #${purchaseToDelete.invoiceNumber} डिलीट किया गया`
            : `Purchase Bill #${purchaseToDelete.invoiceNumber} Deleted`,
        message:
          lang === 'hi'
            ? `${purchaseToDelete.supplierName} का बिल हटाया गया और जोड़ा गया स्टॉक वापस घटा दिया गया।`
            : `Removed bill from ${purchaseToDelete.supplierName} and reverted added stock from inventory.`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'खरीद बिल डिलीट नहीं हुआ' : 'Failed to Delete Purchase Bill',
        message: err?.message || 'Error reverting stock for deleted purchase bill',
      });
    }
  };

  // Save / Update Product Master
  const handleSaveProduct = (product: Product, isNew: boolean) => {
    try {
      if (!product.name?.trim()) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'प्रोडक्ट का नाम ज़रूरी है' : 'Product Name Required',
          message: lang === 'hi' ? 'कृपया प्रोडक्ट का नाम दर्ज करें।' : 'Please enter a valid product name.',
        });
        return;
      }

      if (isNew) {
        setProducts([product, ...products]);
        setMovements([
          {
            id: generateUniqueId(`mov-${product.id}`),
            productId: product.id,
            productName: product.name,
            type: 'adjustment',
            cartonQty: Math.floor(product.totalPieces / (product.packSize || 1)),
            pieceQty: product.totalPieces % (product.packSize || 1),
            totalPiecesDelta: product.totalPieces,
            remainingTotalPieces: product.totalPieces,
            notes: 'Opening Stock in Master',
            timestamp: new Date().toISOString(),
          },
          ...movements,
        ]);
        logActivity({
          category: 'inventory',
          actionType: 'product_added',
          title: `New Product Added: ${product.name}`,
          titleHi: `नया प्रोडक्ट जोड़ा गया: ${product.name}`,
          description: `1 Box = ${product.packSize} Ladi • Opening Stock: ${product.totalPieces} Ladi • Sale: ₹${product.salePriceCarton}/Box, ₹${product.salePricePiece}/Ladi`,
          descriptionHi: `1 बॉक्स = ${product.packSize} लड़ी • शुरुआती स्टॉक: ${product.totalPieces} लड़ी • बिक्री: ₹${product.salePriceCarton}/Box, ₹${product.salePricePiece}/Ladi`,
          referenceId: product.id,
        });
        showToast({
          type: 'success',
          title: lang === 'hi' ? 'नया प्रोडक्ट जोड़ा गया!' : 'New Product Created!',
          message: `${product.name} • 1 Box = ${product.packSize} Ladi (${product.category || 'General'})`,
        });
      } else {
        setProducts(products.map((p) => (p.id === product.id ? product : p)));
        logActivity({
          category: 'inventory',
          actionType: 'product_edited',
          title: `Product Updated: ${product.name}`,
          titleHi: `प्रोडक्ट एडिट किया गया: ${product.name}`,
          description: `Stock: ${product.totalPieces} Ladi • Sale: ₹${product.salePriceCarton}/Box, ₹${product.salePricePiece}/Ladi • Buy: ₹${product.purchaseRateCarton}/Box`,
          descriptionHi: `स्टॉक: ${product.totalPieces} लड़ी • बिक्री: ₹${product.salePriceCarton}/Box, ₹${product.salePricePiece}/Ladi • खरीद: ₹${product.purchaseRateCarton}/Box`,
          referenceId: product.id,
        });
        showToast({
          type: 'success',
          title: lang === 'hi' ? 'प्रोडक्ट अपडेट हो गया!' : 'Product Updated!',
          message: `${product.name} • Sale: ₹${product.salePriceCarton}/Box, ₹${product.salePricePiece}/Ladi`,
        });
      }
      setIsProductFormOpen(false);
      setProductToEdit(null);
      setSelectedProductForDetail(null);
      setOpenDetailWithAddStock(false);
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'प्रोडक्ट सेव नहीं हुआ' : 'Failed to Save Product',
        message: err?.message || 'Unexpected error saving product details',
      });
    }
  };

  // Update Product Photo(s) directly from Inventory Card, Detail Modal, or Image Carousel Lightbox
  const handleUpdateProductImage = (
    targetProduct: Product,
    newImageOrImages: string | string[] | undefined
  ) => {
    try {
      const nowIso = new Date().toISOString();
      const normalizedImages: string[] = Array.isArray(newImageOrImages)
        ? newImageOrImages.filter(Boolean)
        : newImageOrImages
        ? [newImageOrImages]
        : [];
      const primaryImage = normalizedImages[0] || undefined;

      const updated = products.map((p) =>
        p.id === targetProduct.id
          ? {
              ...p,
              image: primaryImage,
              images: normalizedImages.length > 0 ? normalizedImages : undefined,
              updatedAt: nowIso,
            }
          : p
      );
      setProducts(updated);

      if (selectedProductForDetail && selectedProductForDetail.id === targetProduct.id) {
        setSelectedProductForDetail({
          ...selectedProductForDetail,
          image: primaryImage,
          images: normalizedImages.length > 0 ? normalizedImages : undefined,
          updatedAt: nowIso,
        });
      }

      showToast({
        type: 'success',
        title:
          normalizedImages.length > 0
            ? lang === 'hi'
              ? `प्रोडक्ट फोटो सेव हो गई! (${normalizedImages.length} फोटो)`
              : `Product Photos Saved! (${normalizedImages.length})`
            : lang === 'hi'
            ? 'प्रोडक्ट फोटो हटा दी गई'
            : 'Product Photo Removed',
        message: targetProduct.name,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'फोटो सेव करने में समस्या' : 'Failed to Save Photo',
        message: err?.message || 'Could not update product image',
      });
    }
  };

  // Quick Add Stock to individual product with Selling Price for Box and Ladi
  const handleQuickAddStock = (
    product: Product,
    addedCartons: number,
    addedPieces: number,
    newSalePriceCarton?: number,
    newSalePricePiece?: number,
    newPurchaseRateCarton?: number
  ) => {
    try {
      const piecesToAdd = addedCartons * product.packSize + addedPieces;
      if (piecesToAdd <= 0) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'स्टॉक संख्या गलत है' : 'Invalid Stock Quantity',
          message:
            lang === 'hi'
              ? 'कृपया जोड़ने के लिए कम से कम 1 बॉक्स या 1 लड़ी भरें।'
              : 'Please enter at least 1 Box or 1 Ladi to add into stock.',
        });
        return;
      }

      const newTotal = product.totalPieces + piecesToAdd;

      const effectiveSaleBox =
        newSalePriceCarton !== undefined && newSalePriceCarton > 0
          ? newSalePriceCarton
          : product.salePriceCarton;
      const effectiveSalePiece =
        newSalePricePiece !== undefined && newSalePricePiece > 0
          ? newSalePricePiece
          : product.salePricePiece;
      const effectivePurchaseBox =
        newPurchaseRateCarton !== undefined && newPurchaseRateCarton > 0
          ? newPurchaseRateCarton
          : product.purchaseRateCarton;

      const updated = products.map((p) =>
        p.id === product.id
          ? {
              ...p,
              totalPieces: newTotal,
              salePriceCarton: effectiveSaleBox,
              salePricePiece: effectiveSalePiece,
              purchaseRateCarton: effectivePurchaseBox,
              updatedAt: new Date().toISOString(),
            }
          : p
      );
      setProducts(updated);

      setMovements([
        {
          id: generateUniqueId(`mov-${product.id}`),
          productId: product.id,
          productName: product.name,
          type: 'purchase',
          cartonQty: addedCartons,
          pieceQty: addedPieces,
          totalPiecesDelta: piecesToAdd,
          remainingTotalPieces: newTotal,
          notes: `Restock: +${addedCartons} Box, +${addedPieces} Ladi (Sale: ₹${effectiveSaleBox}/Box, ₹${effectiveSalePiece}/Ladi)`,
          timestamp: new Date().toISOString(),
        },
        ...movements,
      ]);

      // Auto-close detail & manual stock modal after stock is added
      setSelectedProductForDetail(null);
      setOpenDetailWithAddStock(false);

      logActivity({
        category: 'inventory',
        actionType: 'stock_added',
        title: `Stock Added: ${product.name}`,
        titleHi: `स्टॉक गोदाम में जोड़ा गया: ${product.name}`,
        description: `+${addedCartons} Box, +${addedPieces} Ladi (+${piecesToAdd} Ladi) • Total Stock: ${newTotal} Ladi`,
        descriptionHi: `+${addedCartons} बॉक्स, +${addedPieces} लड़ी (+${piecesToAdd} लड़ी) • कुल स्टॉक: ${newTotal} लड़ी`,
        referenceId: product.id,
      });

      showToast({
        type: 'success',
        title: lang === 'hi' ? 'स्टॉक गोदाम में जुड़ गया!' : 'Stock Added Successfully!',
        message: `${product.name}: +${addedCartons} Box${addedPieces > 0 ? `, +${addedPieces} Ladi` : ''}`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'स्टॉक अपडेट फेल हुआ' : 'Failed to Add Stock',
        message: err?.message || 'Error updating product inventory',
      });
    }
  };

  const handleDeleteProduct = (productId: string) => {
    try {
      const targetProd = products.find((p) => p.id === productId);
      setProducts((prev) => {
        const updated = prev.filter((p) => p.id !== productId);
        saveStoredProducts(updated);
        return updated;
      });
      setSelectedProductForDetail(null);
      setIsProductFormOpen(false);
      setProductToEdit(null);

      if (targetProd) {
        logActivity({
          category: 'inventory',
          actionType: 'product_deleted',
          title: `Product Deleted: ${targetProd.name}`,
          titleHi: `प्रोडक्ट डिलीट किया गया: ${targetProd.name}`,
          description: `Removed "${targetProd.name}" (${targetProd.totalPieces} Ladi) from master inventory`,
          descriptionHi: `"${targetProd.name}" (${targetProd.totalPieces} लड़ी) को गोदाम मास्टर से हटाया गया`,
          referenceId: targetProd.id,
        });
      }

      showToast({
        type: 'warning',
        title: lang === 'hi' ? 'प्रोडक्ट हटा दिया गया' : 'Product Deleted',
        message: targetProd
          ? `"${targetProd.name}" इन्वेंटरी से डिलीट कर दिया गया।`
          : lang === 'hi'
          ? 'आइटम इन्वेंटरी से हटाया गया।'
          : 'Product removed from master inventory.',
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'प्रोडक्ट डिलीट नहीं हुआ' : 'Failed to Delete Product',
        message: err?.message || 'Error deleting product',
      });
    }
  };

  const handleBulkDeleteProducts = (productIds: string[]) => {
    try {
      if (!productIds || productIds.length === 0) return;
      const idSet = new Set(productIds);
      setProducts((prev) => {
        const updated = prev.filter((p) => !idSet.has(p.id));
        saveStoredProducts(updated);
        return updated;
      });
      if (selectedProductForDetail && idSet.has(selectedProductForDetail.id)) {
        setSelectedProductForDetail(null);
      }
      if (productToEdit && idSet.has(productToEdit.id)) {
        setIsProductFormOpen(false);
        setProductToEdit(null);
      }
      showToast({
        type: 'warning',
        title:
          lang === 'hi'
            ? `${productIds.length} प्रोडक्ट्स डिलीट किए गए`
            : `${productIds.length} Products Deleted`,
        message:
          lang === 'hi'
            ? 'चुने गए सभी आइटम इन्वेंटरी से सफलतापूर्वक हटा दिए गए हैं।'
            : 'All selected items have been removed from master inventory.',
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'बल्क डिलीट फेल हुआ' : 'Bulk Delete Failed',
        message: err?.message || 'Could not delete selected products',
      });
    }
  };

  const handleBulkUpdateCategory = (productIds: string[], newCategory: string) => {
    try {
      const trimmedCat = newCategory.trim();
      if (!trimmedCat) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'कैटेगरी का नाम खाली है' : 'Category Name Empty',
          message: lang === 'hi' ? 'कृपया सही कैटेगरी चुनें या लिखें।' : 'Please enter a valid category name.',
        });
        return;
      }
      const idSet = new Set(productIds);
      const nowIso = new Date().toISOString();
      setProducts((prev) => {
        const updated = prev.map((p) =>
          idSet.has(p.id)
            ? {
                ...p,
                category: trimmedCat,
                updatedAt: nowIso,
              }
            : p
        );
        saveStoredProducts(updated);
        return updated;
      });
      showToast({
        type: 'success',
        title: lang === 'hi' ? 'कैटेगरी अपडेट हो गई!' : 'Category Updated!',
        message:
          lang === 'hi'
            ? `${productIds.length} आइटम्स को "${trimmedCat}" कैटेगरी में जोड़ा गया।`
            : `Moved ${productIds.length} items to "${trimmedCat}" category.`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'कैटेगरी बदलने में त्रुटि' : 'Failed to Update Category',
        message: err?.message || 'Error updating product categories',
      });
    }
  };

  // Merge duplicate or manually selected stock items into a single product after user reviews final name
  const handleMergeProductGroups = (groups: MergeGroupPayload[]) => {
    try {
      if (!groups || groups.length === 0) return;

      const nowIso = new Date().toISOString();
      let nextProducts = [...products];
      let nextBills = [...bills];
      let nextMovements = [...movements];
      const newMergeMovements: StockMovement[] = [];
      let totalMergedGroups = 0;
      let totalMergedItems = 0;
      const mergedFinalNames: string[] = [];

      groups.forEach((grp) => {
        const sourceItems = nextProducts.filter((p) => grp.sourceProductIds.includes(p.id));
        if (sourceItems.length < 2) return;

        const targetProd =
          sourceItems.find((p) => p.id === grp.targetProductId) || sourceItems[0];
        const targetId = targetProd.id;
        const removedIds = sourceItems.filter((p) => p.id !== targetId).map((p) => p.id);
        const removedIdSet = new Set(removedIds);

        const combinedTotalPieces = sourceItems.reduce(
          (sum, p) => sum + (p.totalPieces || 0),
          0
        );

        // Combine all unique images across merged products
        const imgSet = new Set<string>();
        sourceItems.forEach((p) => {
          getProductImages(p).forEach((imgUrl) => {
            if (imgUrl) imgSet.add(imgUrl);
          });
        });
        const combinedImages = Array.from(imgSet);
        const finalCleanName = (grp.finalName || targetProd.name).trim();
        const finalPackSize = Math.max(1, grp.finalPackSize || targetProd.packSize || 12);

        // Update surviving product and remove duplicates
        nextProducts = nextProducts
          .filter((p) => !removedIdSet.has(p.id))
          .map((p) =>
            p.id === targetId
              ? {
                  ...p,
                  name: finalCleanName,
                  hindiName: grp.finalHindiName || p.hindiName,
                  category: grp.finalCategory || p.category,
                  packSize: finalPackSize,
                  totalPieces: combinedTotalPieces,
                  salePriceCarton:
                    grp.finalSalePriceCarton !== undefined
                      ? grp.finalSalePriceCarton
                      : p.salePriceCarton,
                  salePricePiece:
                    grp.finalSalePricePiece !== undefined
                      ? grp.finalSalePricePiece
                      : p.salePricePiece,
                  purchaseRateCarton:
                    grp.finalPurchaseRateCarton !== undefined
                      ? grp.finalPurchaseRateCarton
                      : p.purchaseRateCarton,
                  image: combinedImages[0] || p.image,
                  images: combinedImages.length > 0 ? combinedImages : p.images,
                  updatedAt: nowIso,
                }
              : p
          );

        // Update productId references in bills so future bill edits affect the merged product
        nextBills = nextBills.map((b) => {
          let billChanged = false;
          const updatedItems = b.items.map((it) => {
            if (removedIdSet.has(it.productId)) {
              billChanged = true;
              return {
                ...it,
                productId: targetId,
              };
            }
            return it;
          });
          const updatedSchemeId =
            b.cartSchemeFreeProductId && removedIdSet.has(b.cartSchemeFreeProductId)
              ? targetId
              : b.cartSchemeFreeProductId;
          if (updatedSchemeId !== b.cartSchemeFreeProductId) {
            billChanged = true;
          }
          return billChanged
            ? {
                ...b,
                items: updatedItems,
                cartSchemeFreeProductId: updatedSchemeId,
              }
            : b;
        });

        // Re-link historical stock movements from removed IDs to targetId
        nextMovements = nextMovements.map((m) =>
          removedIdSet.has(m.productId)
            ? {
                ...m,
                productId: targetId,
                productName: finalCleanName,
              }
            : m
        );

        const { cartons: mergedBoxes, loosePieces: mergedLoose } = decomposePieces(
          combinedTotalPieces,
          finalPackSize
        );
        const oldPartsDesc = sourceItems
          .map((s) => `"${s.name}" (${s.totalPieces}L)`)
          .join(' + ');

        newMergeMovements.push({
          id: generateUniqueId(`mov-merge-${targetId}`),
          productId: targetId,
          productName: finalCleanName,
          type: 'adjustment',
          cartonQty: mergedBoxes,
          pieceQty: mergedLoose,
          totalPiecesDelta: combinedTotalPieces - targetProd.totalPieces,
          remainingTotalPieces: combinedTotalPieces,
          notes: `Merged ${sourceItems.length} stocks (${oldPartsDesc}) → "${finalCleanName}" (${combinedTotalPieces} Ladi)`,
          timestamp: nowIso,
        });

        totalMergedGroups += 1;
        totalMergedItems += sourceItems.length;
        mergedFinalNames.push(`"${finalCleanName}" (${combinedTotalPieces} Ladi)`);
      });

      if (totalMergedGroups === 0) return;

      const updatedMovementsList = [...newMergeMovements, ...nextMovements];
      setProducts(nextProducts);
      saveStoredProducts(nextProducts);
      setBills(nextBills);
      saveStoredBills(nextBills);
      setMovements(updatedMovementsList);
      saveStoredMovements(updatedMovementsList);

      showToast({
        type: 'success',
        title:
          lang === 'hi'
            ? `✨ ${totalMergedItems} स्टॉक आइटम सफलतापूर्वक मर्ज हो गए!`
            : `✨ Merged ${totalMergedItems} Stock Items Successfully!`,
        message: mergedFinalNames.slice(0, 3).join(' • '),
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'स्टॉक मर्ज करने में त्रुटि' : 'Failed to Merge Stocks',
        message: err?.message || 'Error merging products',
      });
    }
  };

  // Handle Physical Stock Audit & Automatically Log Differences as 'adjustment' Movements
  const handleCommitStockAudit = (
    adjustments: StockAuditAdjustmentItem[],
    auditNote?: string
  ) => {
    try {
      if (!adjustments || adjustments.length === 0) return;

      const now = new Date();
      const nowIso = now.toISOString();
      const dateCode = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(
        2,
        '0'
      )}${String(now.getDate()).padStart(2, '0')}`;
      const auditRef = `AUD-${dateCode}-${Math.floor(100 + Math.random() * 900)}`;

      const adjustmentMap = new Map<string, StockAuditAdjustmentItem>();
      adjustments.forEach((adj) => {
        adjustmentMap.set(adj.productId, adj);
      });

      const newMovements: StockMovement[] = [];
      let adjustedCount = 0;

      const updatedProducts = products.map((p) => {
        const adj = adjustmentMap.get(p.id);
        if (!adj) return p;

        const physicalTotal = Math.max(0, Math.floor(adj.physicalTotalPieces));
        const deltaPieces = physicalTotal - p.totalPieces;
        if (deltaPieces === 0) return p;

        adjustedCount += 1;
        const absDelta = Math.abs(deltaPieces);
        const { cartons: deltaBoxes, loosePieces: deltaLoose } = decomposePieces(
          absDelta,
          p.packSize
        );
        const sysDecomposed = decomposePieces(p.totalPieces, p.packSize);
        const physDecomposed = decomposePieces(physicalTotal, p.packSize);

        const noteParts = [
          `Stock Audit: System ${sysDecomposed.cartons}B+${sysDecomposed.loosePieces}L (${p.totalPieces}L) → Physical ${physDecomposed.cartons}B+${physDecomposed.loosePieces}L (${physicalTotal}L)`,
        ];
        if (adj.note) noteParts.push(adj.note);
        if (auditNote) noteParts.push(auditNote);

        newMovements.push({
          id: generateUniqueId(`mov-audit-${p.id}`),
          productId: p.id,
          productName: p.name,
          type: 'adjustment',
          cartonQty: deltaBoxes,
          pieceQty: deltaLoose,
          totalPiecesDelta: deltaPieces,
          remainingTotalPieces: physicalTotal,
          referenceId: auditRef,
          notes: noteParts.join(' • '),
          timestamp: nowIso,
        });

        return {
          ...p,
          totalPieces: physicalTotal,
          updatedAt: nowIso,
        };
      });

      if (adjustedCount === 0) return;

      const nextMovements = [...newMovements, ...movements];
      setProducts(updatedProducts);
      setMovements(nextMovements);
      saveStoredProducts(updatedProducts);
      saveStoredMovements(nextMovements);

      showToast({
        type: 'success',
        title:
          lang === 'hi'
            ? `स्टॉक ऑडिट सेव हो गया (${auditRef})`
            : `Stock Audit Saved (${auditRef})`,
        message:
          lang === 'hi'
            ? `${adjustedCount} आइटम्स का अंतर Adjustment हिस्ट्री में दर्ज कर दिया गया।`
            : `Logged ${adjustedCount} physical stock difference(s) as Adjustment movements.`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'स्टॉक ऑडिट सेव नहीं हुआ' : 'Failed to Save Stock Audit',
        message: err?.message || 'Error committing stock audit adjustments',
      });
    }
  };

  // Handle Delete Bill (Cancel wrong bill & restore deducted stock back to godown if stock was deducted)
  const handleDeleteBill = (billId: string) => {
    try {
      const billToDelete = bills.find((b) => b.id === billId);
      if (!billToDelete) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'बिल नहीं मिला' : 'Bill Not Found',
          message: lang === 'hi' ? 'यह बिल पहले ही डिलीट हो चुका है।' : 'Could not find the bill to delete.',
        });
        return;
      }

      const wasNoStockDeduction = Boolean(billToDelete.noStockDeduction || billToDelete.isOldPadBill);

      // 1. Restore stock to products ONLY if stock was originally deducted
      if (!wasNoStockDeduction) {
        let updatedProducts = [...products];
        const newMovements: StockMovement[] = [];

        billToDelete.items.forEach((item) => {
          const freeLadi = item.freePieceQty || 0;
          const piecesToRestore = item.cartonQty * item.packSize + item.pieceQty + freeLadi;

          updatedProducts = updatedProducts.map((p) => {
            if (p.id === item.productId) {
              const restoredTotal = p.totalPieces + piecesToRestore;
              newMovements.push({
                id: generateUniqueId(`mov-${item.productId}`),
                productId: p.id,
                productName: p.name,
                type: 'adjustment',
                cartonQty: item.cartonQty,
                pieceQty: item.pieceQty + freeLadi,
                totalPiecesDelta: piecesToRestore,
                remainingTotalPieces: restoredTotal,
                referenceId: billToDelete.billNumber,
                notes: `Bill Cancelled: ${billToDelete.billNumber} (स्टॉक वापस जोड़ा गया)`,
                timestamp: new Date().toISOString(),
              });
              return {
                ...p,
                totalPieces: restoredTotal,
                updatedAt: new Date().toISOString(),
              };
            }
            return p;
          });
        });

        const cartFreeQty = billToDelete.cartSchemeFreeQty || 0;
        if (cartFreeQty > 0 && billToDelete.cartSchemeFreeProductId) {
          updatedProducts = updatedProducts.map((p) => {
            if (p.id === billToDelete.cartSchemeFreeProductId) {
              const restoredTotal = p.totalPieces + cartFreeQty;
              newMovements.push({
                id: generateUniqueId(`mov-scheme-${p.id}`),
                productId: p.id,
                productName: p.name,
                type: 'adjustment',
                cartonQty: 0,
                pieceQty: cartFreeQty,
                totalPiecesDelta: cartFreeQty,
                remainingTotalPieces: restoredTotal,
                referenceId: billToDelete.billNumber,
                notes: `Bill Cancelled (Scheme Free Restored): ${billToDelete.billNumber}`,
                timestamp: new Date().toISOString(),
              });
              return {
                ...p,
                totalPieces: restoredTotal,
                updatedAt: new Date().toISOString(),
              };
            }
            return p;
          });
        }

        if (billToDelete.mixBoxes && billToDelete.mixBoxes.length > 0) {
          billToDelete.mixBoxes.forEach((box) => {
            const boxFreeQty = box.freeLadiQty || 0;
            const freeProdId = box.freeProductId || box.items[0]?.productId;
            if (boxFreeQty > 0 && freeProdId) {
              updatedProducts = updatedProducts.map((p) => {
                if (p.id === freeProdId) {
                  const restoredTotal = p.totalPieces + boxFreeQty;
                  newMovements.push({
                    id: generateUniqueId(`mov-mixbox-restore-${p.id}`),
                    productId: p.id,
                    productName: p.name,
                    type: 'adjustment',
                    cartonQty: 0,
                    pieceQty: boxFreeQty,
                    totalPiecesDelta: boxFreeQty,
                    remainingTotalPieces: restoredTotal,
                    referenceId: billToDelete.billNumber,
                    notes: `Bill Cancelled (Mix Box Scheme Free Restored): ${billToDelete.billNumber}`,
                    timestamp: new Date().toISOString(),
                  });
                  return {
                    ...p,
                    totalPieces: restoredTotal,
                    updatedAt: new Date().toISOString(),
                  };
                }
                return p;
              });
            }
          });
        }

        const updatedMovements = [...newMovements, ...movements];
        setProducts(updatedProducts);
        setMovements(updatedMovements);
        saveStoredProducts(updatedProducts);
        saveStoredMovements(updatedMovements);
      }

      const updatedBills = bills.filter((b) => b.id !== billId);
      setBills(updatedBills);
      saveStoredBills(updatedBills);

      logActivity({
        category: 'billing',
        actionType: 'bill_deleted',
        title: `Bill Cancelled & Deleted #${billToDelete.billNumber}`,
        titleHi: `बिल रद्द व डिलीट किया गया #${billToDelete.billNumber}`,
        description: `Customer: ${billToDelete.customerName || 'Cash Customer'} • ₹${billToDelete.totalAmount.toLocaleString('en-IN')}${
          wasNoStockDeduction ? ' (Old Pad Bill)' : ' (Stock restored to godown)'
        }`,
        descriptionHi: `ग्राहक: ${billToDelete.customerName || 'Cash Customer'} • ₹${billToDelete.totalAmount.toLocaleString('en-IN')}${
          wasNoStockDeduction ? ' (पुराना पैड बिल)' : ' (स्टॉक वापस गोदाम में जुड़ गया)'
        }`,
        amount: billToDelete.totalAmount,
        paymentMethod: billToDelete.paymentMethod,
        referenceId: billToDelete.id,
        referenceNumber: billToDelete.billNumber,
        customerName: billToDelete.customerName,
      });

      if (latestBill?.id === billId) {
        setIsSuccessModalOpen(false);
        setLatestBill(null);
      }

      showToast({
        type: 'warning',
        title:
          lang === 'hi'
            ? `बिल #${billToDelete.billNumber} रद्द व डिलीट किया गया`
            : `Bill #${billToDelete.billNumber} Cancelled & Deleted`,
        message: wasNoStockDeduction
          ? lang === 'hi'
            ? `${billToDelete.customerName} का पुराना पैड बिल हटा दिया गया (स्टॉक में कोई बदलाव नहीं)।`
            : `Deleted Old Pad bill for ${billToDelete.customerName} (Stock unchanged).`
          : lang === 'hi'
          ? `${billToDelete.customerName} का बिल हटाया गया और उसका सारा स्टॉक वापस गोदाम में जोड़ दिया गया।`
          : `Deleted bill for ${billToDelete.customerName} and restored all items back to stock.`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'बिल डिलीट करने में समस्या' : 'Failed to Delete Bill',
        message: err?.message || 'Error deleting bill and restoring stock',
      });
    }
  };

  // Handle Edit Bill: First reverse old stock deduction, then apply new stock deduction, recalculate Udhar balance & save Edit Log
  const handleEditBill = (updatedBill: Bill) => {
    try {
      const oldBill = bills.find((b) => b.id === updatedBill.id);
      if (!oldBill) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'बिल नहीं मिला' : 'Bill Not Found',
          message: lang === 'hi' ? 'एडिट करने के लिए बिल नहीं मिला।' : 'Could not find bill to edit.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const stockDeltaMap = new Map<string, number>();

      // Step 1: Reverse old stock deduction (if old bill deducted stock)
      const oldHadNoStockCut = Boolean(oldBill.noStockDeduction || oldBill.isOldPadBill);
      if (!oldHadNoStockCut) {
        oldBill.items.forEach((item) => {
          const oldUsed = item.cartonQty * item.packSize + item.pieceQty + (item.freePieceQty || 0);
          stockDeltaMap.set(item.productId, (stockDeltaMap.get(item.productId) || 0) + oldUsed);
        });
        if ((oldBill.cartSchemeFreeQty || 0) > 0 && oldBill.cartSchemeFreeProductId) {
          stockDeltaMap.set(
            oldBill.cartSchemeFreeProductId,
            (stockDeltaMap.get(oldBill.cartSchemeFreeProductId) || 0) + (oldBill.cartSchemeFreeQty || 0)
          );
        }
        if (oldBill.mixBoxes && oldBill.mixBoxes.length > 0) {
          oldBill.mixBoxes.forEach((box) => {
            const boxFreeQty = box.freeLadiQty || 0;
            const freeProdId = box.freeProductId || box.items[0]?.productId;
            if (boxFreeQty > 0 && freeProdId) {
              stockDeltaMap.set(freeProdId, (stockDeltaMap.get(freeProdId) || 0) + boxFreeQty);
            }
          });
        }
      }

      // Step 2: Apply new stock deduction (if updated bill deducts stock)
      const newHasNoStockCut = Boolean(updatedBill.noStockDeduction || updatedBill.isOldPadBill);
      if (!newHasNoStockCut) {
        updatedBill.items.forEach((item) => {
          const newUsed = item.cartonQty * item.packSize + item.pieceQty + (item.freePieceQty || 0);
          stockDeltaMap.set(item.productId, (stockDeltaMap.get(item.productId) || 0) - newUsed);
        });
        if ((updatedBill.cartSchemeFreeQty || 0) > 0 && updatedBill.cartSchemeFreeProductId) {
          stockDeltaMap.set(
            updatedBill.cartSchemeFreeProductId,
            (stockDeltaMap.get(updatedBill.cartSchemeFreeProductId) || 0) - (updatedBill.cartSchemeFreeQty || 0)
          );
        }
        if (updatedBill.mixBoxes && updatedBill.mixBoxes.length > 0) {
          updatedBill.mixBoxes.forEach((box) => {
            const boxFreeQty = box.freeLadiQty || 0;
            const freeProdId = box.freeProductId || box.items[0]?.productId;
            if (boxFreeQty > 0 && freeProdId) {
              stockDeltaMap.set(freeProdId, (stockDeltaMap.get(freeProdId) || 0) - boxFreeQty);
            }
          });
        }
      }

      // Step 3: Apply net stock delta to products & log stock adjustment movements
      const newMovements: StockMovement[] = [];
      const updatedProducts = products.map((p) => {
        const delta = stockDeltaMap.get(p.id) || 0;
        if (delta === 0) return p;

        const nextTotalPieces = Math.max(0, p.totalPieces + delta);
        const absDelta = Math.abs(delta);
        const decomposed = decomposePieces(absDelta, p.packSize);

        newMovements.push({
          id: generateUniqueId(`mov-edit-${p.id}`),
          productId: p.id,
          productName: p.name,
          type: 'adjustment',
          cartonQty: decomposed.cartons,
          pieceQty: decomposed.loosePieces,
          totalPiecesDelta: delta,
          remainingTotalPieces: nextTotalPieces,
          referenceId: updatedBill.billNumber,
          notes: `Bill Edited: #${updatedBill.billNumber} (${delta > 0 ? `+${delta}L restored` : `${delta}L deducted`})`,
          timestamp: nowIso,
        });

        return {
          ...p,
          totalPieces: nextTotalPieces,
          updatedAt: nowIso,
        };
      });

      if (newMovements.length > 0) {
        const nextMovements = [...newMovements, ...movements];
        setProducts(updatedProducts);
        setMovements(nextMovements);
        saveStoredProducts(updatedProducts);
        saveStoredMovements(nextMovements);
      }

      // Step 4: Save updated bill & update customer directory
      const updatedBills = bills.map((b) => (b.id === updatedBill.id ? updatedBill : b));
      setBills(updatedBills);
      saveStoredBills(updatedBills);

      if (updatedBill.customerName && updatedBill.customerName !== 'Walk-in Customer') {
        upsertCustomerInStorage(
          updatedBill.customerName,
          updatedBill.customerPhone,
          updatedBill.customerAddress
        );
      }

      const latestEditEntry =
        updatedBill.editHistory && updatedBill.editHistory.length > 0
          ? updatedBill.editHistory[0]
          : undefined;
      const editDetailLines = latestEditEntry
        ? latestEditEntry.changes.map((c) => `${c.field}: ${c.oldValue} → ${c.newValue}`)
        : [
            `Total: ₹${oldBill.totalAmount.toLocaleString('en-IN')} → ₹${updatedBill.totalAmount.toLocaleString('en-IN')}`,
          ];

      logActivity({
        category: 'edit',
        actionType: 'bill_edited',
        title: `Bill Edited #${updatedBill.billNumber}`,
        titleHi: `बिल एडिट किया गया #${updatedBill.billNumber}`,
        description: `Customer: ${updatedBill.customerName || 'Cash Customer'} • Updated Total: ₹${updatedBill.totalAmount.toLocaleString('en-IN')}`,
        descriptionHi: `ग्राहक: ${updatedBill.customerName || 'Cash Customer'} • नया कुल बिल: ₹${updatedBill.totalAmount.toLocaleString('en-IN')}`,
        amount: updatedBill.totalAmount,
        paymentMethod: updatedBill.paymentMethod,
        referenceId: latestEditEntry?.id || updatedBill.id,
        referenceNumber: updatedBill.billNumber,
        customerName: updatedBill.customerName,
        details: editDetailLines,
      });

      if (latestBill?.id === updatedBill.id) {
        setLatestBill(updatedBill);
      }

      setBillToEdit(null);

      showToast({
        type: 'success',
        title:
          lang === 'hi'
            ? `बिल #${updatedBill.billNumber} अपडेट हो गया!`
            : `Bill #${updatedBill.billNumber} Edited & Updated!`,
        message:
          lang === 'hi'
            ? `स्टॉक और खाता बैलेंस ऑटोमैटिक एडजस्ट कर दिया गया है (कुल ₹${updatedBill.totalAmount.toLocaleString('en-IN')})`
            : `Stock and ledger balance automatically adjusted (Total ₹${updatedBill.totalAmount.toLocaleString('en-IN')})`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'बिल एडिट करने में समस्या' : 'Failed to Edit Bill',
        message: err?.message || 'Error updating bill and adjusting stock',
      });
    }
  };

  // Settle Udhar Bill completely
  const handleSettleUdhar = (billId: string) => {
    try {
      const targetBill = bills.find((b) => b.id === billId);
      if (!targetBill) return;

      const remainingToPay = Math.max(0, targetBill.totalAmount - (targetBill.paidAmount || 0));
      const nowIso = new Date().toISOString();
      const paymentRecord = {
        id: generateUniqueId('pay'),
        billId: targetBill.id,
        billNumber: targetBill.billNumber,
        customerName: targetBill.customerName,
        customerPhone: targetBill.customerPhone,
        amount: remainingToPay,
        paymentMethod: 'cash' as const,
        notes: 'Full Udhar Settlement',
        date: nowIso,
        createdAt: nowIso,
      };

      const updated = bills.map((b) =>
        b.id === billId
          ? {
              ...b,
              isUdharPaid: true,
              paidAmount: b.totalAmount,
              updatedAt: nowIso,
              payments: [...(b.payments || []), paymentRecord],
            }
          : b
      );
      setBills(updated);
      saveStoredBills(updated);

      logActivity({
        category: 'payment',
        actionType: 'payment_collected',
        title: `Full Udhar Settled (#${targetBill.billNumber})`,
        titleHi: `उधार पूरा चुकता हुआ (#${targetBill.billNumber})`,
        description: `Customer: ${targetBill.customerName} • Received ₹${remainingToPay.toLocaleString('en-IN')}`,
        descriptionHi: `ग्राहक: ${targetBill.customerName} • ₹${remainingToPay.toLocaleString('en-IN')} पूरा जमा`,
        amount: remainingToPay,
        paymentMethod: 'cash',
        referenceId: paymentRecord.id,
        referenceNumber: targetBill.billNumber,
        customerName: targetBill.customerName,
      });

      if (latestBill && latestBill.id === billId) {
        const fresh = updated.find((b) => b.id === billId);
        if (fresh) setLatestBill(fresh);
      }

      showToast({
        type: 'success',
        title: lang === 'hi' ? 'उधार पूरा चुकता हो गया!' : 'Udhar Fully Settled!',
        message:
          lang === 'hi'
            ? `${targetBill.customerName} • ₹${remainingToPay.toLocaleString('en-IN')} जमा (बिल #${targetBill.billNumber})`
            : `${targetBill.customerName} • ₹${remainingToPay.toLocaleString('en-IN')} received (Bill #${targetBill.billNumber})`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'उधार चुकता करने में समस्या' : 'Failed to Settle Udhar',
        message: err?.message || 'Error settling udhar bill',
      });
    }
  };

  // Record Part Payment against an Udhar or Old Pad Udhar bill (or FIFO across customer's pending Udhar bills)
  // Supports Smart Chutta / Waiver Settlement: records exact physical cash/UPI received while waiving the small difference as discount so due becomes ₹0!
  const handleRecordPartPayment = (payment: {
    billId?: string;
    customerName: string;
    customerPhone?: string;
    amount: number;
    paymentMethod: 'cash' | 'upi';
    notes?: string;
    settleWithWaiver?: boolean;
    waiverDiscount?: number;
    paymentDate?: string;
  }) => {
    try {
      if (!payment.amount || payment.amount <= 0) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'गलत पेमेंट राशि' : 'Invalid Payment Amount',
          message: lang === 'hi' ? 'कृपया ₹0 से अधिक राशि दर्ज करें।' : 'Please enter a payment amount greater than ₹0.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const effectivePayDate = payment.paymentDate || nowIso;
      let totalWaivedAmount = 0;

      const paymentRecord: PaymentRecord = {
        id: generateUniqueId('pay'),
        billId: payment.billId,
        customerName: payment.customerName,
        customerPhone: payment.customerPhone,
        amount: payment.amount,
        paymentMethod: payment.paymentMethod,
        notes: payment.notes,
        date: effectivePayDate,
        createdAt: effectivePayDate,
      };

      let updatedBills = [...bills];

      if (payment.billId) {
        // Case 1: Allocate to specific bill
        updatedBills = updatedBills.map((b) => {
          if (b.id === payment.billId) {
            const currentPaid = b.paidAmount || 0;
            const remainingBefore = Math.max(0, b.totalAmount - currentPaid);
            const newPaid = currentPaid + payment.amount;
            const rawShortfall = Math.max(0, remainingBefore - payment.amount);
            const appliedWaiver = payment.settleWithWaiver
              ? payment.waiverDiscount !== undefined && payment.waiverDiscount > 0
                ? payment.waiverDiscount
                : rawShortfall
              : 0;

            totalWaivedAmount += appliedWaiver;

            const nextTotalAmount =
              appliedWaiver > 0
                ? Math.max(newPaid, b.totalAmount - appliedWaiver)
                : b.totalAmount;
            const nextDiscount = (b.discount || 0) + appliedWaiver;
            const isFullyPaid = Boolean(payment.settleWithWaiver) || newPaid >= nextTotalAmount;

            const waiverNote =
              appliedWaiver > 0
                ? payment.notes
                  ? `${payment.notes} (₹${appliedWaiver} छुट्टा/छूट सेटल)`
                  : lang === 'hi'
                  ? `₹${payment.amount} जमा + ₹${appliedWaiver} छुट्टा/छूट में पूर्ण सेटल`
                  : `₹${payment.amount} Paid + ₹${appliedWaiver} Chutta Waiver (Full Settle)`
                : payment.notes;

            return {
              ...b,
              totalAmount: nextTotalAmount,
              discount: nextDiscount,
              paidAmount: newPaid,
              isUdharPaid: isFullyPaid,
              updatedAt: nowIso,
              payments: [
                ...(b.payments || []),
                {
                  ...paymentRecord,
                  billNumber: b.billNumber,
                  amount: payment.amount,
                  notes: waiverNote,
                },
              ],
            };
          }
          return b;
        });
      } else {
        // Case 2: Allocate sequentially across customer's pending udhar bills (FIFO)
        let unallocated = payment.amount;
        const customerPendingBills = updatedBills.filter(
          (b) =>
            b.customerName.trim().toLowerCase() === payment.customerName.trim().toLowerCase() &&
            b.paymentMethod === 'udhar' &&
            !b.isUdharPaid
        );

        if (customerPendingBills.length === 0) {
          showToast({
            type: 'warning',
            title:
              lang === 'hi'
                ? 'कोई बाकी उधार बिल नहीं मिला'
                : 'No Pending Udhar Bill Found',
            message:
              lang === 'hi'
                ? 'यदि यह पुराने पैड का बिल है, तो पहले बिलिंग टैब में "पैड का उधार (No Stock Cut)" से बिल चढ़ाएं।'
                : 'If this is an old pad bill, please add it first in Billing using "Old Pad Udhar (No Stock Cut)".',
          });
          return;
        }

        updatedBills = updatedBills.map((b) => {
          if (customerPendingBills.some((cb) => cb.id === b.id)) {
            const currentPaid = b.paidAmount || 0;
            const remainingOnBill = Math.max(0, b.totalAmount - currentPaid);
            if (remainingOnBill <= 0) return b;

            const payToThis = unallocated > 0 ? Math.min(unallocated, remainingOnBill) : 0;
            unallocated -= payToThis;
            const newPaid = currentPaid + payToThis;
            const billShortfall = Math.max(0, remainingOnBill - payToThis);

            if (payment.settleWithWaiver && billShortfall > 0) {
              totalWaivedAmount += billShortfall;
              const nextTotalAmount = Math.max(newPaid, b.totalAmount - billShortfall);
              const nextDiscount = (b.discount || 0) + billShortfall;
              const waiverNote = payment.notes
                ? `${payment.notes} (₹${billShortfall} छुट्टा/छूट सेटल)`
                : lang === 'hi'
                ? `₹${payToThis} जमा + ₹${billShortfall} छुट्टा/छूट में पूर्ण सेटल`
                : `₹${payToThis} Paid + ₹${billShortfall} Chutta Waiver (Full Settle)`;

              return {
                ...b,
                totalAmount: nextTotalAmount,
                discount: nextDiscount,
                paidAmount: newPaid,
                isUdharPaid: true,
                updatedAt: nowIso,
                payments:
                  payToThis > 0
                    ? [
                        ...(b.payments || []),
                        {
                          ...paymentRecord,
                          amount: payToThis,
                          billNumber: b.billNumber,
                          billId: b.id,
                          notes: waiverNote,
                        },
                      ]
                    : b.payments,
              };
            }

            if (payToThis > 0) {
              const isFullyPaid = newPaid >= b.totalAmount;
              return {
                ...b,
                paidAmount: newPaid,
                isUdharPaid: isFullyPaid,
                updatedAt: nowIso,
                payments: [
                  ...(b.payments || []),
                  {
                    ...paymentRecord,
                    amount: payToThis,
                    billNumber: b.billNumber,
                    billId: b.id,
                  },
                ],
              };
            }
          }
          return b;
        });
      }

      upsertCustomerInStorage(payment.customerName, payment.customerPhone);

      setBills(updatedBills);
      saveStoredBills(updatedBills);

      logActivity({
        category: 'payment',
        actionType: 'payment_collected',
        title: `Payment Collected: ${payment.customerName}`,
        titleHi: `पेमेंट / कलेक्शन जमा: ${payment.customerName}`,
        description: `Received ₹${payment.amount.toLocaleString('en-IN')} via ${payment.paymentMethod.toUpperCase()}${
          totalWaivedAmount > 0 ? ` (+₹${totalWaivedAmount} Chutta Waiver)` : ''
        }${payment.notes ? ` • ${payment.notes}` : ''}`,
        descriptionHi: `${payment.paymentMethod.toUpperCase()} से ₹${payment.amount.toLocaleString('en-IN')} जमा${
          totalWaivedAmount > 0 ? ` (+₹${totalWaivedAmount} छुट्टा छूट)` : ''
        }${payment.notes ? ` • ${payment.notes}` : ''}`,
        amount: payment.amount,
        paymentMethod: payment.paymentMethod,
        referenceId: paymentRecord.id,
        customerName: payment.customerName,
        timestamp: effectivePayDate,
      });

      if (latestBill) {
        const fresh = updatedBills.find((b) => b.id === latestBill.id);
        if (fresh) setLatestBill(fresh);
      }

      if (totalWaivedAmount > 0) {
        showToast({
          type: 'success',
          title:
            lang === 'hi'
              ? 'बिल पूरा सेटल हो गया! (छुट्टा/छूट लागू)'
              : 'Bill Settled with Chutta Waiver!',
          message:
            lang === 'hi'
              ? `${payment.customerName} • ₹${payment.amount.toLocaleString('en-IN')} जमा (${payment.paymentMethod.toUpperCase()}) + ₹${totalWaivedAmount.toLocaleString('en-IN')} छूट • बकाया ₹0`
              : `${payment.customerName} • ₹${payment.amount.toLocaleString('en-IN')} paid (${payment.paymentMethod.toUpperCase()}) + ₹${totalWaivedAmount.toLocaleString('en-IN')} waived • Due ₹0`,
        });
      } else {
        showToast({
          type: 'success',
          title: lang === 'hi' ? 'पेमेंट / कलेक्शन जमा हो गया!' : 'Payment Recorded!',
          message: `${payment.customerName} • +₹${payment.amount.toLocaleString('en-IN')} (${payment.paymentMethod.toUpperCase()})`,
        });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'पेमेंट सेव नहीं हुआ' : 'Failed to Record Payment',
        message: err?.message || 'Error recording customer payment',
      });
    }
  };

  // Switch an individual Bill or Udhar Recovery payment between UPI and Cash (keeps total balance 100% invariant and records transfer history)
  const handleSwitchPaymentMode = (params: {
    billId: string;
    paymentId?: string;
    fromMode: 'cash' | 'upi';
    toMode: 'cash' | 'upi';
    amount: number;
    isUdharRecovery: boolean;
  }) => {
    try {
      if (params.fromMode === params.toMode) return;
      const targetBill = bills.find((b) => b.id === params.billId);
      if (!targetBill) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'बिल नहीं मिला' : 'Bill Not Found',
          message:
            lang === 'hi'
              ? 'पेमेंट मोड ट्रांसफर करने के लिए बिल नहीं मिला।'
              : 'Could not find bill to transfer payment mode.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      let effectivePaymentId = params.paymentId;

      const updatedBills = bills.map((b) => {
        if (b.id !== params.billId) return b;

        if (!params.isUdharRecovery) {
          // Direct Cash/UPI sale bill: switch bill.paymentMethod
          const updatedPayments =
            b.payments && b.payments.length > 0
              ? b.payments.map((p) => ({
                  ...p,
                  paymentMethod: params.toMode,
                }))
              : b.payments;

          return {
            ...b,
            paymentMethod: params.toMode,
            payments: updatedPayments,
            updatedAt: nowIso,
          };
        }

        // Udhar Recovery payment: switch matching payment record inside b.payments
        if (b.payments && b.payments.length > 0) {
          let matched = false;
          const nextPayments = b.payments.map((p, idx) => {
            const pKey = p.id || `pay-${b.id}-${idx}`;
            if (
              (params.paymentId && (p.id === params.paymentId || pKey === params.paymentId)) ||
              (!params.paymentId && !matched && p.paymentMethod === params.fromMode)
            ) {
              matched = true;
              effectivePaymentId = p.id || pKey;
              return {
                ...p,
                id: effectivePaymentId,
                paymentMethod: params.toMode,
              };
            }
            return p;
          });

          return {
            ...b,
            payments: nextPayments,
            updatedAt: nowIso,
          };
        }

        // Legacy settled Udhar bill without explicit payments array: materialize a PaymentRecord with the new mode
        const newPayId = generateUniqueId('pay');
        effectivePaymentId = newPayId;
        const synthPayment: PaymentRecord = {
          id: newPayId,
          billId: b.id,
          billNumber: b.billNumber,
          customerName: b.customerName,
          customerPhone: b.customerPhone,
          amount: params.amount || b.totalAmount,
          paymentMethod: params.toMode,
          notes:
            lang === 'hi'
              ? `पूर्ण उधार चुकता (${params.fromMode.toUpperCase()} → ${params.toMode.toUpperCase()})`
              : `Full Udhar Settled (${params.fromMode.toUpperCase()} → ${params.toMode.toUpperCase()})`,
          date: b.updatedAt || b.createdAt,
          createdAt: b.updatedAt || b.createdAt,
        };

        return {
          ...b,
          payments: [synthPayment],
          updatedAt: nowIso,
        };
      });

      const transferRecord: PaymentTransferRecord = {
        id: generateUniqueId('trf'),
        fromMode: params.fromMode,
        toMode: params.toMode,
        amount: params.amount,
        kind: 'payment_switch',
        billId: targetBill.id,
        billNumber: targetBill.billNumber,
        paymentId: effectivePaymentId,
        customerName: targetBill.customerName || 'Cash Customer',
        notes: params.isUdharRecovery
          ? lang === 'hi'
            ? `उधार वसूली पेमेंट ${params.fromMode.toUpperCase()} से ${params.toMode.toUpperCase()} में ट्रांसफर`
            : `Udhar recovery switched from ${params.fromMode.toUpperCase()} to ${params.toMode.toUpperCase()}`
          : lang === 'hi'
          ? `बिल #${targetBill.billNumber} पेमेंट ${params.fromMode.toUpperCase()} से ${params.toMode.toUpperCase()} में ट्रांसफर`
          : `Bill #${targetBill.billNumber} switched from ${params.fromMode.toUpperCase()} to ${params.toMode.toUpperCase()}`,
        createdAt: nowIso,
      };

      const nextTransfers = [transferRecord, ...paymentTransfers];
      setBills(updatedBills);
      saveStoredBills(updatedBills);
      setPaymentTransfers(nextTransfers);
      saveStoredPaymentTransfers(nextTransfers);

      if (latestBill?.id === params.billId) {
        const fresh = updatedBills.find((b) => b.id === params.billId);
        if (fresh) setLatestBill(fresh);
      }

      showToast({
        type: 'success',
        title:
          lang === 'hi'
            ? `₹${params.amount.toLocaleString('en-IN')} ${params.fromMode.toUpperCase()} → ${params.toMode.toUpperCase()} ट्रांसफर!`
            : `Transferred ₹${params.amount.toLocaleString('en-IN')} (${params.fromMode.toUpperCase()} → ${params.toMode.toUpperCase()})`,
        message:
          lang === 'hi'
            ? `${targetBill.customerName || 'Cash Customer'} (#${targetBill.billNumber}) • दोनों बैलेंस अपडेट हो गए`
            : `${targetBill.customerName || 'Cash Customer'} (#${targetBill.billNumber}) • Balances updated & logged in history`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'पेमेंट ट्रांसफर नहीं हुआ' : 'Transfer Failed',
        message: err?.message || 'Error switching payment mode',
      });
    }
  };

  // Create a custom contra balance transfer between UPI and Cash (e.g., UPI balance moved to Cash drawer or Cash deposited to UPI)
  const handleCreateBalanceTransfer = (params: {
    fromMode: 'cash' | 'upi';
    toMode: 'cash' | 'upi';
    amount: number;
    notes?: string;
  }) => {
    try {
      const cleanAmount = Math.round(Number(params.amount) || 0);
      if (cleanAmount <= 0 || params.fromMode === params.toMode) {
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'गलत ट्रांसफर राशि' : 'Invalid Transfer Amount',
          message:
            lang === 'hi'
              ? 'कृपया ट्रांसफर के लिए ₹0 से अधिक राशि दर्ज करें।'
              : 'Please enter an amount greater than ₹0.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const record: PaymentTransferRecord = {
        id: generateUniqueId('trf-bal'),
        fromMode: params.fromMode,
        toMode: params.toMode,
        amount: cleanAmount,
        kind: 'balance_contra',
        notes:
          params.notes ||
          (lang === 'hi'
            ? `${params.fromMode.toUpperCase()} से ${params.toMode.toUpperCase()} में बैलेंस ट्रांसफर`
            : `Balance transferred from ${params.fromMode.toUpperCase()} to ${params.toMode.toUpperCase()}`),
        createdAt: nowIso,
      };

      const nextTransfers = [record, ...paymentTransfers];
      setPaymentTransfers(nextTransfers);
      saveStoredPaymentTransfers(nextTransfers);

      showToast({
        type: 'success',
        title:
          lang === 'hi'
            ? `₹${cleanAmount.toLocaleString('en-IN')} ${params.fromMode.toUpperCase()} से ${params.toMode.toUpperCase()} में ट्रांसफर हो गया!`
            : `₹${cleanAmount.toLocaleString('en-IN')} Transferred (${params.fromMode.toUpperCase()} → ${params.toMode.toUpperCase()})`,
        message:
          lang === 'hi'
            ? `${params.toMode.toUpperCase()} में +₹${cleanAmount.toLocaleString('en-IN')} बढ़ गया और ${params.fromMode.toUpperCase()} से -₹${cleanAmount.toLocaleString('en-IN')} कम हो गया।`
            : `+₹${cleanAmount.toLocaleString('en-IN')} added to ${params.toMode.toUpperCase()} and deducted from ${params.fromMode.toUpperCase()}.`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'ट्रांसफर सेव नहीं हुआ' : 'Failed to Save Transfer',
        message: err?.message || 'Error recording balance transfer',
      });
    }
  };

  // Undo / Revert a recorded UPI ⇄ Cash transfer from history
  const handleUndoPaymentTransfer = (transferId: string) => {
    try {
      const target = paymentTransfers.find((t) => t.id === transferId);
      if (!target) return;

      const nowIso = new Date().toISOString();

      if (target.kind === 'payment_switch' && target.billId) {
        const updatedBills = bills.map((b) => {
          if (b.id !== target.billId) return b;

          if (target.paymentId && b.payments && b.payments.length > 0) {
            const nextPayments = b.payments.map((p, idx) => {
              const pKey = p.id || `pay-${b.id}-${idx}`;
              if (p.id === target.paymentId || pKey === target.paymentId) {
                return {
                  ...p,
                  paymentMethod: target.fromMode,
                };
              }
              return p;
            });
            return {
              ...b,
              payments: nextPayments,
              updatedAt: nowIso,
            };
          }

          return {
            ...b,
            paymentMethod: target.fromMode,
            updatedAt: nowIso,
          };
        });

        setBills(updatedBills);
        saveStoredBills(updatedBills);
      }

      const nextTransfers = paymentTransfers.filter((t) => t.id !== transferId);
      setPaymentTransfers(nextTransfers);
      saveStoredPaymentTransfers(nextTransfers);

      showToast({
        type: 'info',
        title:
          lang === 'hi'
            ? `ट्रांसफर वापस पलट दिया गया (Undo ₹${target.amount.toLocaleString('en-IN')})`
            : `Transfer Reverted (₹${target.amount.toLocaleString('en-IN')})`,
        message:
          lang === 'hi'
            ? `${target.toMode.toUpperCase()} से वापस ${target.fromMode.toUpperCase()} में सेट कर दिया गया।`
            : `Restored ₹${target.amount.toLocaleString('en-IN')} back to ${target.fromMode.toUpperCase()}.`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'ट्रांसफर अनडू नहीं हुआ' : 'Failed to Undo Transfer',
        message: err?.message || 'Error reverting payment transfer',
      });
    }
  };

  // Reset to Demo Data
  const handleResetDemoData = () => {
    try {
      resetAppToDemoData();
      setProducts(getStoredProducts());
      setBills(getStoredBills());
      setMovements(getStoredMovements());
      setPurchases(getStoredPurchases());
      setSettings(getStoredSettings());
      setExpenses(getStoredExpenses());
      setPaymentTransfers([]);
      saveStoredPaymentTransfers([]);
      setSelectedProductForDetail(null);
      setOpenDetailWithAddStock(false);
      setIsProductFormOpen(false);
      showToast({
        type: 'info',
        title: lang === 'hi' ? 'डेमो डेटा रीसेट हो गया' : 'Demo Data Restored',
        message:
          lang === 'hi'
            ? 'सभी सैंपल प्रोडक्ट्स, बिल और हिस्ट्री रीसेट कर दिए गए हैं।'
            : 'All sample products, bills, and purchase history have been reset.',
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'रीसेट करने में समस्या' : 'Reset Failed',
        message: err?.message || 'Could not reset demo data',
      });
    }
  };

  // Restore Data from Uploaded JSON Backup (Full or Bills-Only)
  const handleRestoreBackup = (backup: AppBackupPayload) => {
    try {
      if (backup.settings) {
        setSettings(backup.settings);
        saveStoredSettings(backup.settings);
      }
      if (Array.isArray(backup.products)) {
        setProducts(backup.products);
        saveStoredProducts(backup.products);
      }
      if (Array.isArray(backup.bills)) {
        setBills(backup.bills);
        saveStoredBills(backup.bills);
      }
      if (Array.isArray(backup.purchases)) {
        setPurchases(backup.purchases);
        saveStoredPurchases(backup.purchases);
      }
      if (Array.isArray(backup.expenses)) {
        setExpenses(backup.expenses);
        saveStoredExpenses(backup.expenses);
      }
      if (Array.isArray(backup.movements)) {
        setMovements(backup.movements);
        saveStoredMovements(backup.movements);
      }

      setSelectedProductForDetail(null);
      setOpenDetailWithAddStock(false);
      setIsProductFormOpen(false);
      setIsSuccessModalOpen(false);

      showToast({
        type: 'success',
        title:
          backup.backupType === 'bills_only'
            ? lang === 'hi'
              ? 'सभी बिल सफलतापूर्वक रीस्टोर हो गए!'
              : 'All Bills Restored Successfully!'
            : lang === 'hi'
            ? 'पूरा दुकान डेटा सफलतापूर्वक रीस्टोर हो गया!'
            : 'Full Shop Backup Restored Successfully!',
        message:
          backup.backupType === 'bills_only'
            ? `${backup.bills?.length ?? 0} Sale Bills • ${backup.purchases?.length ?? 0} Purchase Bills`
            : `${backup.products?.length ?? products.length} Items • ${backup.bills?.length ?? bills.length} Sale Bills • ${backup.purchases?.length ?? purchases.length} Purchase Bills • ${backup.expenses?.length ?? expenses.length} Expenses`,
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'बैकअप रीस्टोर फेल हुआ!' : 'Backup Restore Failed',
        message: err?.message || 'Could not restore data from backup file',
      });
    }
  };

  // Low Stock Count for badge
  const lowStockCount = products.filter((p) =>
    isLowStock(p.totalPieces, p.lowStockThresholdPieces)
  ).length;

  return (
    <ToastProvider lang={lang}>
      <div
        className={`min-h-screen ${
          isDarkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-800'
        } flex flex-col items-center justify-start transition-colors duration-200 ${
          isDesktopFrame ? 'py-4 md:py-8' : ''
        }`}
      >
        {/* Offline Alert Strip */}
        {!isOnline && (
          <div className="w-full bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-bold text-center flex items-center justify-center gap-2 shadow-xs z-50">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <span>
              {lang === 'hi'
                ? 'ऑफलाइन मोड सक्रिय — सभी बिल व स्टॉक आपके फोन में सुरक्षित सेव हो रहे हैं।'
                : 'Offline Mode Active — All billing & box/ladi inventory is saved locally on device.'}
            </span>
          </div>
        )}

        {/* Main Container: Mobile viewport or Phone Frame */}
        <div
          ref={scrollContainerRef}
          className={`w-full max-w-md ${
            isDarkMode
              ? 'bg-slate-900 border-slate-800 text-slate-100'
              : 'bg-white border-slate-200 text-slate-800'
          } min-h-screen flex flex-col relative transition-colors duration-300 ${
            isDesktopFrame
              ? 'rounded-[40px] shadow-2xl border-8 border-slate-800 dark:border-slate-700 overflow-y-auto overflow-x-hidden min-h-[850px] max-h-[92vh]'
              : 'shadow-sm'
          }`}
        >
          {/* Phone Frame Speaker / Dynamic Island on desktop simulation */}
          {isDesktopFrame && (
            <div className="bg-slate-900 py-1.5 flex items-center justify-center shrink-0">
              <div className="w-24 h-4 bg-black rounded-full flex items-center justify-center gap-2">
                <span className="w-2 h-2 rounded-full bg-slate-800" />
                <span className="w-8 h-1 rounded-full bg-slate-800" />
              </div>
            </div>
          )}

          {/* Header */}
          <MobileHeader
            settings={settings}
            isOnline={isOnline}
            lang={lang}
            isHidden={areBarsHidden}
            isDarkMode={isDarkMode}
            onToggleDarkMode={toggleDarkMode}
            isDesktopFrame={isDesktopFrame}
            onToggleDesktopFrame={() => setIsDesktopFrame(!isDesktopFrame)}
            isMenuActive={Boolean(activeFullPage)}
            onOpenMenu={() => {
              setActiveFullPage((prev) => (prev ? null : 'menu'));
            }}
            onOpenProfile={() => {
              setActiveFullPage('profile');
            }}
          />

          {/* Screen Router View with Smooth Transitions & Error Boundary */}
          <main className="flex-1 p-3 overflow-x-hidden">
            <AppErrorBoundary
              key={activeFullPage || currentTab}
              sectionName={(activeFullPage || currentTab).toUpperCase()}
              onResetToHome={() => {
                setActiveFullPage(null);
                setCurrentTab('home');
              }}
              lang={lang}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeFullPage || currentTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                >
                  {activeFullPage === 'menu' ? (
                    <MenuScreen
                      settings={settings}
                      bills={bills}
                      lang={lang}
                      onSetLang={(nextLang) => {
                        if (nextLang !== lang) {
                          setLang(nextLang);
                          showToast({
                            type: 'info',
                            title:
                              nextLang === 'hi'
                                ? 'हिन्दी भाषा चुन ली गई'
                                : 'Switched to English',
                            duration: 1800,
                          });
                        }
                      }}
                      isDarkMode={isDarkMode}
                      onToggleDarkMode={toggleDarkMode}
                      onOpenProfile={() => setActiveFullPage('profile')}
                      onOpenLedger={() => setActiveFullPage('ledger')}
                      onOpenHistory={() => setActiveFullPage('history')}
                      onOpenApkDownload={() => setActiveFullPage('apk')}
                      onCloseMenu={() => setActiveFullPage(null)}
                    />
                  ) : activeFullPage === 'profile' ? (
                    <ProfileScreen
                      settings={settings}
                      products={products}
                      bills={bills}
                      purchases={purchases}
                      expenses={expenses}
                      movements={movements}
                      onBack={() => setActiveFullPage('menu')}
                      onSave={(newSettings) => {
                        setSettings(newSettings);
                        saveStoredSettings(newSettings);
                        logActivity({
                          category: 'settings',
                          actionType: 'settings_updated',
                          title: 'Shop Profile Updated',
                          titleHi: 'दुकान प्रोफाइल अपडेट की गई',
                          description: `${newSettings.shopName} • ${newSettings.phone || ''} • ${newSettings.address || ''}`,
                          descriptionHi: `${newSettings.shopName} • ${newSettings.phone || ''} • ${newSettings.address || ''}`,
                        });
                        showToast({
                          type: 'success',
                          title:
                            lang === 'hi'
                              ? 'दुकान प्रोफाइल सेव हो गई!'
                              : 'Shop Profile Saved!',
                          message: newSettings.shopName,
                        });
                      }}
                      onRestoreBackup={handleRestoreBackup}
                      onResetDemoData={handleResetDemoData}
                      lang={lang}
                    />
                  ) : activeFullPage === 'ledger' ? (
                    <LedgerScreen
                      bills={bills}
                      settings={settings}
                      onBack={() => setActiveFullPage('menu')}
                      onSettleUdhar={handleSettleUdhar}
                      onRecordPartPayment={handleRecordPartPayment}
                      onViewBill={(bill) => {
                        const fresh = bills.find((b) => b.id === bill.id) || bill;
                        setLatestBill(fresh);
                        setIsSuccessModalOpen(true);
                      }}
                      onEditBill={(bill) => {
                        const fresh = bills.find((b) => b.id === bill.id) || bill;
                        setBillToEdit(fresh);
                      }}
                      onUpdateCustomerInBills={(oldNormKey, newName, newPhone) => {
                        const updated = bills.map((b) => {
                          const bNorm = (b.customerName || '')
                            .trim()
                            .toLowerCase()
                            .replace(/\s+/g, '');
                          if (bNorm === oldNormKey) {
                            return {
                              ...b,
                              customerName: newName,
                              customerPhone:
                                newPhone !== undefined && newPhone !== ''
                                  ? newPhone
                                  : b.customerPhone,
                            };
                          }
                          return b;
                        });
                        setBills(updated);
                        saveStoredBills(updated);
                        logActivity({
                          category: 'customer',
                          actionType: 'customer_updated',
                          title: `Customer Profile Updated: ${newName}`,
                          titleHi: `ग्राहक प्रोफाइल अपडेट: ${newName}`,
                          description: `Customer details updated${newPhone ? ` (${newPhone})` : ''}`,
                          descriptionHi: `ग्राहक की जानकारी अपडेट की गई${newPhone ? ` (${newPhone})` : ''}`,
                          customerName: newName,
                        });
                      }}
                      lang={lang}
                    />
                  ) : activeFullPage === 'history' ? (
                    <HistoryScreen
                      activityHistory={activityHistory}
                      bills={bills}
                      movements={movements}
                      purchases={purchases}
                      expenses={expenses}
                      paymentTransfers={paymentTransfers}
                      onBack={() => setActiveFullPage('menu')}
                      onViewBill={(bill) => {
                        const fresh = bills.find((b) => b.id === bill.id) || bill;
                        setLatestBill(fresh);
                        setIsSuccessModalOpen(true);
                      }}
                      lang={lang}
                    />
                  ) : activeFullPage === 'apk' ? (
                    <ApkDownloadScreen
                      onBack={() => setActiveFullPage('menu')}
                      lang={lang}
                    />
                  ) : (
                    <>
                      {currentTab === 'home' && (
                        <DashboardScreen
                          products={products}
                          bills={bills}
                          settings={settings}
                          expenses={expenses}
                          onOpenExpenseModal={() => setIsExpenseModalOpen(true)}
                          lang={lang}
                          onNavigate={(tab, subTab) => {
                            if (tab === 'reports' && subTab) {
                              setInitialReportSubTab(subTab as any);
                            }
                            setActiveFullPage(null);
                            setCurrentTab(tab);
                          }}
                          onOpenAddProduct={() => {
                            setProductToEdit(null);
                            setIsProductFormOpen(true);
                          }}
                          onViewBill={(bill) => {
                            const fresh = bills.find((b) => b.id === bill.id) || bill;
                            setLatestBill(fresh);
                            setIsSuccessModalOpen(true);
                          }}
                        />
                      )}

                      {currentTab === 'billing' && (
                        <BillingScreen
                          products={products}
                          bills={bills}
                          settings={settings}
                          lang={lang}
                          isBarsHidden={areBarsHidden}
                          onSaveBill={handleSaveBill}
                          onOpenSuccessModal={(bill) => {
                            setLatestBill(bill);
                            setIsSuccessModalOpen(true);
                          }}
                        />
                      )}

                      {currentTab === 'inventory' && (
                        <InventoryScreen
                          products={products}
                          movements={movements}
                          lang={lang}
                          onOpenAddProduct={() => {
                            setProductToEdit(null);
                            setIsProductFormOpen(true);
                          }}
                          onSelectProduct={(product) => {
                            setSelectedProductForDetail(product);
                            setOpenDetailWithAddStock(false);
                          }}
                          onOpenAddStock={(product) => {
                            setSelectedProductForDetail(product);
                            setOpenDetailWithAddStock(true);
                          }}
                          onDeleteProduct={handleDeleteProduct}
                          onBulkDeleteProducts={handleBulkDeleteProducts}
                          onBulkUpdateCategory={handleBulkUpdateCategory}
                          onCommitStockAudit={handleCommitStockAudit}
                          onMergeProductGroups={handleMergeProductGroups}
                          onUpdateProductImage={handleUpdateProductImage}
                        />
                      )}

                      {currentTab === 'scan' && (
                        <ScanBillScreen
                          products={products}
                          purchases={purchases}
                          onConfirmPurchase={handleConfirmPurchase}
                          onDeletePurchase={handleDeletePurchase}
                          lang={lang}
                        />
                      )}

                      {currentTab === 'reports' && (
                        <ReportsScreen
                          bills={bills}
                          products={products}
                          settings={settings}
                          expenses={expenses}
                          paymentTransfers={paymentTransfers}
                          initialTab={initialReportSubTab}
                          onOpenExpenseModal={() => setIsExpenseModalOpen(true)}
                          onDeleteExpense={handleDeleteExpense}
                          onSettleUdhar={handleSettleUdhar}
                          onRecordPartPayment={handleRecordPartPayment}
                          onSwitchPaymentMode={handleSwitchPaymentMode}
                          onCreateBalanceTransfer={handleCreateBalanceTransfer}
                          onUndoPaymentTransfer={handleUndoPaymentTransfer}
                          onViewBill={(bill) => {
                            const fresh = bills.find((b) => b.id === bill.id) || bill;
                            setLatestBill(fresh);
                            setIsSuccessModalOpen(true);
                          }}
                          onEditBill={(bill) => {
                            const fresh = bills.find((b) => b.id === bill.id) || bill;
                            setBillToEdit(fresh);
                          }}
                          onDeleteBill={handleDeleteBill}
                          lang={lang}
                        />
                      )}
                    </>
                  )}
                </motion.div>
              </AnimatePresence>
            </AppErrorBoundary>
          </main>

          {/* Bottom Navigation */}
          <BottomNavigation
            currentTab={currentTab}
            onTabChange={(tab) => {
              if (tab === 'reports') {
                setInitialReportSubTab('daily');
              }
              setActiveFullPage(null);
              setCurrentTab(tab);
            }}
            cartCount={0}
            lowStockCount={lowStockCount}
            lang={lang}
            isHidden={areBarsHidden}
          />
        </div>

        {/* MODALS */}
        {/* 1. Add / Edit Product Modal */}
        <ProductFormModal
          isOpen={isProductFormOpen}
          onClose={() => {
            setIsProductFormOpen(false);
            setProductToEdit(null);
          }}
          onSave={handleSaveProduct}
          onDelete={handleDeleteProduct}
          productToEdit={productToEdit}
          lang={lang}
        />

        {/* 2. Product Detail Modal */}
        <ProductDetailModal
          product={selectedProductForDetail}
          movements={movements}
          isOpen={Boolean(selectedProductForDetail)}
          defaultOpenAddStock={openDetailWithAddStock}
          onClose={() => {
            setSelectedProductForDetail(null);
            setOpenDetailWithAddStock(false);
          }}
          onEdit={(prod) => {
            setSelectedProductForDetail(null);
            setOpenDetailWithAddStock(false);
            setProductToEdit(prod);
            setIsProductFormOpen(true);
          }}
          onQuickAddStock={handleQuickAddStock}
          onUpdateProductImage={handleUpdateProductImage}
          onDelete={handleDeleteProduct}
          lang={lang}
        />

        {/* 3. Bill Success / Print / WhatsApp Modal */}
        <BillSuccessModal
          bill={latestBill}
          settings={settings}
          isOpen={isSuccessModalOpen}
          onClose={() => setIsSuccessModalOpen(false)}
          onEditBill={(bill) => {
            setIsSuccessModalOpen(false);
            const fresh = bills.find((b) => b.id === bill.id) || bill;
            setBillToEdit(fresh);
          }}
          lang={lang}
        />

        {/* 3b. Edit Bill Modal */}
        <EditBillModal
          bill={billToEdit}
          products={products}
          isOpen={Boolean(billToEdit)}
          onClose={() => setBillToEdit(null)}
          onSaveEditedBill={handleEditBill}
          lang={lang}
        />

        {/* 4. Daily Shop Expense Modal */}
        <ExpenseModal
          isOpen={isExpenseModalOpen}
          onClose={() => setIsExpenseModalOpen(false)}
          onSaveExpense={handleSaveExpense}
          onDeleteExpense={handleDeleteExpense}
          expenses={expenses}
          lang={lang}
        />
      </div>
    </ToastProvider>
  );
}

