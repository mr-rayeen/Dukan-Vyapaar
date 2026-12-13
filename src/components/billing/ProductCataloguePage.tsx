import React, { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { BillItem, Product } from '../../types';
import { getProductImages } from '../../utils/imageUtils';
import { matchesSpaceInsensitive } from '../../utils/searchUtils';
import { useBackHandler } from '../../utils/hapticAndBack';
import {
  ArrowLeft,
  LayoutGrid,
  List,
  Search,
  X,
  ShoppingCart,
  Plus,
  Minus,
  ChevronLeft,
  ChevronRight,
  Package,
  Check,
  Sparkles,
  ZoomIn,
} from 'lucide-react';

interface ProductCataloguePageProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  cart: BillItem[];
  totalCartLadi: number;
  totalCartValue: number;
  isOldPadBill?: boolean;
  onAddLadiToCart: (product: Product) => void;
  onUpdateLadiQty: (productId: string, cartonQty: number, pieceQty: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onOpenCartDrawer: () => void;
  initialSelectedProduct?: Product | null;
  lang: 'hi' | 'en';
}

export const ProductCataloguePage: React.FC<ProductCataloguePageProps> = ({
  isOpen,
  onClose,
  products,
  cart,
  totalCartLadi,
  totalCartValue,
  isOldPadBill = false,
  onAddLadiToCart,
  onUpdateLadiQty,
  onRemoveFromCart,
  onOpenCartDrawer,
  initialSelectedProduct = null,
  lang,
}) => {
  // Default Grid view with top-right toggle to List view
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Full-Screen Product Slide View state (null = browsing catalogue grid/list, number = active product index in filteredProducts)
  const [activeProductId, setActiveProductId] = useState<string | null>(
    initialSelectedProduct?.id || null
  );
  // Active photo index if the current product has multiple photos
  const [activePhotoIdx, setActivePhotoIdx] = useState<number>(0);
  // Touch swipe tracking for sliding to Next / Previous product
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setActiveProductId(initialSelectedProduct?.id || null);
      setActivePhotoIdx(0);
    }
  }, [isOpen, initialSelectedProduct?.id]);

  // If full-screen product slide is open inside Catalogue, back swipe returns to Catalogue grid first
  useBackHandler(
    Boolean(isOpen && activeProductId),
    () => setActiveProductId(null),
    63
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    let list = [...products];
    if (selectedCategory !== 'all') {
      list = list.filter((p) => p.category === selectedCategory);
    }
    if (searchQuery.trim()) {
      list = list.filter((p) =>
        matchesSpaceInsensitive(
          searchQuery,
          p.name,
          p.hindiName,
          p.category,
          p.barcode
        )
      );
    }
    return list;
  }, [products, selectedCategory, searchQuery]);

  if (!isOpen) return null;

  // Determine current product in Full View
  const activeProductIndex = activeProductId
    ? filteredProducts.findIndex((p) => p.id === activeProductId)
    : -1;
  const activeProduct =
    activeProductIndex >= 0
      ? filteredProducts[activeProductIndex]
      : activeProductId
      ? products.find((p) => p.id === activeProductId) || null
      : null;

  const handleOpenProductFullView = (product: Product) => {
    setActiveProductId(product.id);
    setActivePhotoIdx(0);
  };

  const handleSlideToNextProduct = () => {
    if (filteredProducts.length <= 1) return;
    const nextIdx =
      activeProductIndex >= 0
        ? (activeProductIndex + 1) % filteredProducts.length
        : 0;
    setActiveProductId(filteredProducts[nextIdx].id);
    setActivePhotoIdx(0);
  };

  const handleSlideToPrevProduct = () => {
    if (filteredProducts.length <= 1) return;
    const prevIdx =
      activeProductIndex >= 0
        ? (activeProductIndex - 1 + filteredProducts.length) %
          filteredProducts.length
        : 0;
    setActiveProductId(filteredProducts[prevIdx].id);
    setActivePhotoIdx(0);
  };

  // Get total ladi in cart for a specific product
  const getProductCartLadi = (product: Product) => {
    const item = cart.find((c) => c.productId === product.id);
    if (!item) return 0;
    return item.cartonQty * (item.packSize || 1) + item.pieceQty;
  };

  const handleDecrementLadi = (product: Product) => {
    const item = cart.find((c) => c.productId === product.id);
    if (!item) return;
    if (item.pieceQty > 1 || item.cartonQty > 0) {
      if (item.pieceQty > 0) {
        onUpdateLadiQty(product.id, item.cartonQty, item.pieceQty - 1);
      } else {
        // convert 1 carton into packSize - 1 loose pieces
        onUpdateLadiQty(
          product.id,
          Math.max(0, item.cartonQty - 1),
          Math.max(0, product.packSize - 1)
        );
      }
    } else {
      onRemoveFromCart(product.id);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col animate-in fade-in duration-150">
      {/* =====================================================================
          TOP HEADER: Back Button, Title, Cart Ladi/Value Pill & Top-Right Grid/List Icon
         ===================================================================== */}
      <div className="bg-gradient-to-r from-emerald-700 via-teal-700 to-slate-900 text-white px-3.5 py-3 shadow-md flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (activeProduct) {
                setActiveProductId(null);
              } else {
                onClose();
              }
            }}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition active:scale-95 shrink-0"
            title={lang === 'hi' ? 'वापस जाएं' : 'Go Back'}
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                {activeProduct
                  ? lang === 'hi'
                    ? `प्रोडक्ट व्यू (${
                        activeProductIndex >= 0 ? activeProductIndex + 1 : 1
                      }/${filteredProducts.length})`
                    : `Product View (${
                        activeProductIndex >= 0 ? activeProductIndex + 1 : 1
                      }/${filteredProducts.length})`
                  : lang === 'hi'
                  ? 'ग्राहक प्रोडक्ट कैटलॉग'
                  : 'Product Catalogue'}
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-black truncate">
              {activeProduct
                ? activeProduct.name
                : lang === 'hi'
                ? `सभी प्रोडक्ट्स (${filteredProducts.length})`
                : `All Products (${filteredProducts.length})`}
            </h2>
          </div>
        </div>

        {/* Right Side: Live Cart Summary Badge + Top-Right Grid/List Toggle Icon */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Live Cart Total Ladi & Value Badge */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCartDrawer();
            }}
            className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white flex items-center gap-1.5 transition active:scale-95"
            title={lang === 'hi' ? 'कार्ट देखें' : 'View Cart'}
          >
            <ShoppingCart className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <div className="text-left leading-tight">
              <span className="text-[10px] font-black text-emerald-200 block">
                {totalCartLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
              </span>
              <span className="text-xs font-black text-white block">
                ₹{totalCartValue.toLocaleString('en-IN')}
              </span>
            </div>
          </button>

          {/* Top-Right Corner View Change Icon (Grid View <-> List View) */}
          {!activeProduct ? (
            <button
              type="button"
              onClick={() =>
                setViewMode((prev) => (prev === 'grid' ? 'list' : 'grid'))
              }
              className="p-2.5 rounded-xl bg-white text-slate-900 hover:bg-emerald-50 shadow-sm font-black flex items-center gap-1.5 transition active:scale-95"
              title={
                viewMode === 'grid'
                  ? lang === 'hi'
                    ? 'लिस्ट व्यू में बदलें (List View)'
                    : 'Switch to List View'
                  : lang === 'hi'
                  ? 'ग्रिड व्यू में बदलें (Grid View)'
                  : 'Switch to Grid View'
              }
            >
              {viewMode === 'grid' ? (
                <>
                  <List className="w-4 h-4 text-emerald-700" />
                  <span className="text-[11px] font-black hidden sm:inline">
                    {lang === 'hi' ? 'लिस्ट' : 'List'}
                  </span>
                </>
              ) : (
                <>
                  <LayoutGrid className="w-4 h-4 text-emerald-700" />
                  <span className="text-[11px] font-black hidden sm:inline">
                    {lang === 'hi' ? 'ग्रिड' : 'Grid'}
                  </span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveProductId(null)}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition active:scale-95"
              title={lang === 'hi' ? 'कैटलॉग ग्रिड पर वापस जाएं' : 'Back to Catalogue'}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* =====================================================================
          MODE A: FULL-SCREEN PRODUCT SHOWCASE & SLIDE VIEW (When a product is clicked)
          - Shows ONLY Ladi Price (NO Box Price)
          - Swipe Left/Right or tap Next/Prev to slide to the next product
          - Add to Cart (+1 Ladi) right inside the full view
         ===================================================================== */}
      {activeProduct ? (
        <div
          className="flex-1 flex flex-col justify-between bg-slate-950 text-white overflow-hidden select-none"
          onTouchStart={(e) => {
            setTouchStartX(e.touches[0].clientX);
            setTouchStartY(e.touches[0].clientY);
          }}
          onTouchEnd={(e) => {
            if (touchStartX === null || touchStartY === null) return;
            const deltaX = e.changedTouches[0].clientX - touchStartX;
            const deltaY = e.changedTouches[0].clientY - touchStartY;
            if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY)) {
              if (deltaX < 0) {
                handleSlideToNextProduct();
              } else {
                handleSlideToPrevProduct();
              }
            }
            setTouchStartX(null);
            setTouchStartY(null);
          }}
        >
          {(() => {
            const imgs = getProductImages(activeProduct);
            const safePhotoIdx =
              imgs.length > 0 ? Math.min(activePhotoIdx, imgs.length - 1) : 0;
            const currentImg = imgs[safePhotoIdx];
            const ladiInCart = getProductCartLadi(activeProduct);
            const cartItem = cart.find((c) => c.productId === activeProduct.id);
            const isOutOfStock = activeProduct.totalPieces <= 0;
            const disableAdd = isOutOfStock && !isOldPadBill;

            return (
              <>
                {/* Top Hint Bar inside Full Product View */}
                <div className="px-4 py-2 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setActiveProductId(null)}
                    className="text-emerald-400 hover:underline font-bold flex items-center gap-1"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'hi'
                        ? 'सभी प्रोडक्ट्स देखें (Back to Grid)'
                        : 'Back to All Products'}
                    </span>
                  </button>
                  <span className="text-[11px] text-slate-400 font-semibold">
                    {lang === 'hi'
                      ? '⬅️ स्लाइड करें अगला प्रोडक्ट देखने के लिए ➡️'
                      : '⬅️ Swipe Left/Right for Next Product ➡️'}
                  </span>
                </div>

                {/* Center Product Image & Slide Controls */}
                <div className="relative flex-1 flex flex-col items-center justify-center p-4 overflow-hidden">
                  {/* Previous Product Button */}
                  {filteredProducts.length > 1 && (
                    <button
                      type="button"
                      onClick={handleSlideToPrevProduct}
                      className="absolute left-2 sm:left-4 z-20 p-3 rounded-full bg-white/15 hover:bg-white/30 text-white border border-white/20 shadow-xl backdrop-blur-xs transition active:scale-90"
                      title={
                        lang === 'hi'
                          ? 'पिछला प्रोडक्ट देखें'
                          : 'Previous Product'
                      }
                    >
                      <ChevronLeft className="w-6 h-6" />
                    </button>
                  )}

                  {/* Main Product Image or Visual Showcase Card */}
                  {currentImg ? (
                    <div className="relative flex flex-col items-center justify-center max-h-full">
                      <img
                        src={currentImg}
                        alt={activeProduct.name}
                        className="max-h-[44vh] sm:max-h-[50vh] max-w-[84vw] object-contain rounded-2xl shadow-2xl border-2 border-white/15 bg-white"
                      />
                      {imgs.length > 1 && (
                        <span className="mt-2 px-2.5 py-0.5 rounded-full bg-white/15 text-white text-[10px] font-black">
                          {lang === 'hi' ? 'फोटो' : 'Photo'} {safePhotoIdx + 1} /{' '}
                          {imgs.length}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="w-72 sm:w-80 h-64 rounded-3xl bg-gradient-to-br from-emerald-800 via-teal-800 to-slate-900 border-2 border-emerald-400/40 shadow-2xl p-6 flex flex-col items-center justify-center text-center space-y-3">
                      <div className="w-16 h-16 rounded-2xl bg-white/15 flex items-center justify-center text-emerald-300">
                        <Package className="w-9 h-9" />
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[10px] font-black uppercase">
                        {activeProduct.category}
                      </span>
                      <h3 className="text-lg font-black text-white line-clamp-2">
                        {activeProduct.name}
                      </h3>
                      <div className="text-2xl font-black text-amber-300">
                        ₹{activeProduct.salePricePiece.toLocaleString('en-IN')}{' '}
                        <span className="text-sm font-bold text-emerald-200">
                          / {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Multi-Photo Thumbnails if this product has multiple photos */}
                  {imgs.length > 1 && (
                    <div className="flex items-center gap-2 mt-3 overflow-x-auto max-w-full pb-1">
                      {imgs.map((imgUrl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActivePhotoIdx(idx)}
                          className={`w-12 h-12 rounded-xl overflow-hidden border-2 shrink-0 transition ${
                            idx === safePhotoIdx
                              ? 'border-emerald-400 scale-105 shadow-md'
                              : 'border-white/20 opacity-60 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={imgUrl}
                            alt={`Angle ${idx + 1}`}
                            className="w-full h-full object-cover bg-white"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Next Product Button */}
                  {filteredProducts.length > 1 && (
                    <button
                      type="button"
                      onClick={handleSlideToNextProduct}
                      className="absolute right-2 sm:right-4 z-20 p-3 rounded-full bg-white/15 hover:bg-white/30 text-white border border-white/20 shadow-xl backdrop-blur-xs transition active:scale-90"
                      title={
                        lang === 'hi' ? 'अगला प्रोडक्ट देखें' : 'Next Product'
                      }
                    >
                      <ChevronRight className="w-6 h-6" />
                    </button>
                  )}
                </div>

                {/* Bottom Product Card: ONLY Ladi Price + Add to Cart + Next Product Slide Button + Cart Total Ladi & Value */}
                <div className="p-3.5 sm:p-4 bg-slate-900 border-t border-slate-800 space-y-3">
                  <div className="max-w-lg mx-auto space-y-3">
                    {/* Product Title & ONLY Ladi Rate */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-black">
                            {activeProduct.category}
                          </span>
                          {isOutOfStock && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/30 text-rose-300 text-[10px] font-black">
                              {lang === 'hi' ? 'स्टॉक खत्म' : 'Out of Stock'}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-white truncate mt-1">
                          {activeProduct.name}
                        </h3>
                        {activeProduct.hindiName && (
                          <p className="text-xs text-slate-300 font-semibold truncate">
                            {activeProduct.hindiName}
                          </p>
                        )}
                      </div>

                      {/* ONLY Ladi Price Display (Box Price Hidden as requested!) */}
                      <div className="bg-emerald-950/90 border-2 border-emerald-500/50 rounded-2xl px-3.5 py-2 text-right shrink-0 shadow-lg">
                        <span className="text-[10px] font-extrabold text-emerald-300 uppercase block">
                          {lang === 'hi' ? 'लड़ी भाव (Ladi Rate)' : 'Ladi Price'}
                        </span>
                        <div className="text-xl sm:text-2xl font-black text-amber-300 leading-tight">
                          ₹{activeProduct.salePricePiece.toLocaleString('en-IN')}
                          <span className="text-xs font-bold text-emerald-200 ml-1">
                            / {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Add to Cart / Quantity Stepper + Slide to Next Product Button */}
                    <div className="flex items-center gap-2">
                      {ladiInCart > 0 ? (
                        <div className="flex-1 flex items-center justify-between bg-emerald-950/80 border-2 border-emerald-500 rounded-xl p-1.5">
                          <button
                            type="button"
                            onClick={() => handleDecrementLadi(activeProduct)}
                            className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-black flex items-center justify-center active:scale-95 transition"
                          >
                            <Minus className="w-4 h-4" />
                          </button>

                          <div className="text-center px-2">
                            <span className="text-sm font-black text-emerald-300 block">
                              {ladiInCart} {lang === 'hi' ? 'लड़ी कार्ट में' : 'Ladi in Cart'}
                            </span>
                            <span className="text-[11px] font-bold text-white">
                              ₹{(cartItem?.totalAmount || 0).toLocaleString('en-IN')}
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={disableAdd}
                            onClick={() => onAddLadiToCart(activeProduct)}
                            className="w-10 h-10 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-black flex items-center justify-center active:scale-95 transition"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={disableAdd}
                          onClick={() => onAddLadiToCart(activeProduct)}
                          className={`flex-1 py-3.5 px-4 rounded-xl font-black text-sm flex items-center justify-center gap-2 shadow-lg transition active:scale-95 ${
                            disableAdd
                              ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/50'
                          }`}
                        >
                          <ShoppingCart className="w-4 h-4" />
                          <span>
                            {lang === 'hi'
                              ? '+ कार्ट में जोड़ें (Add to Cart)'
                              : '+ Add to Cart (1 Ladi)'}
                          </span>
                        </button>
                      )}

                      {/* Next Product Slide Button */}
                      {filteredProducts.length > 1 && (
                        <button
                          type="button"
                          onClick={handleSlideToNextProduct}
                          className="py-3.5 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-black text-xs flex items-center gap-1 shrink-0 transition active:scale-95"
                        >
                          <span>{lang === 'hi' ? 'अगला' : 'Next'}</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Live Cart Total Ladi & Total Value Bar at Bottom of Full View */}
                    <div className="bg-slate-800/90 border border-slate-700 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center font-black">
                          <ShoppingCart className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 block">
                            {lang === 'hi'
                              ? 'कार्ट में कुल सामान व राशि'
                              : 'Cart Total Ladi & Value'}
                          </span>
                          <span className="text-xs sm:text-sm font-black text-white">
                            {totalCartLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'} •{' '}
                            <span className="text-emerald-400">
                              ₹{totalCartValue.toLocaleString('en-IN')}
                            </span>
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenCartDrawer();
                        }}
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition active:scale-95"
                      >
                        {lang === 'hi' ? 'कार्ट / बिल देखें →' : 'View Cart →'}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      ) : (
        /* =====================================================================
           MODE B: FULL-PAGE PRODUCT CATALOGUE (GRID VIEW OR LIST VIEW)
           - Shows all products in Grid View by default (or List View via top-right icon)
           - Shows ONLY Ladi Price (NO Box Price)
           - Clicking any product opens Full View (Mode A)
          ===================================================================== */
        <>
          {/* Search & Category Filter Bar */}
          <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 p-3 space-y-2.5 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'कैटलॉग में प्रोडक्ट खोजें...'
                    : 'Search product in catalogue...'
                }
                className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-8 py-2 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {categories.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
                    selectedCategory === 'all'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lang === 'hi' ? 'सभी (All)' : 'All'}
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
                      selectedCategory === cat
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Scrollable Products Area (Grid View or List View) */}
          <div className="flex-1 overflow-y-auto p-3 pb-28">
            {filteredProducts.length === 0 ? (
              <div className="p-8 text-center bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl space-y-2">
                <Package className="w-10 h-10 mx-auto text-slate-400" />
                <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                  {lang === 'hi'
                    ? 'कोई प्रोडक्ट नहीं मिला।'
                    : 'No products found matching your search.'}
                </p>
              </div>
            ) : viewMode === 'grid' ? (
              /* GRID VIEW (Default) - Shows ONLY Ladi Price */
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {filteredProducts.map((product) => {
                  const imgs = getProductImages(product);
                  const coverImg = imgs[0];
                  const ladiInCart = getProductCartLadi(product);
                  const isOutOfStock = product.totalPieces <= 0;
                  const disableAdd = isOutOfStock && !isOldPadBill;

                  return (
                    <div
                      key={product.id}
                      onClick={() => handleOpenProductFullView(product)}
                      className={`rounded-2xl border overflow-hidden flex flex-col justify-between cursor-pointer transition shadow-2xs hover:shadow-md ${
                        ladiInCart > 0
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-2 border-emerald-500'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {/* Product Photo Area */}
                      <div>
                        <div className="relative h-36 sm:h-40 w-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden group">
                          {coverImg ? (
                            <img
                              src={coverImg}
                              alt={product.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-slate-800 to-slate-900 text-white">
                              <Package className="w-8 h-8 text-emerald-400 mb-1.5" />
                              <span className="text-xs font-black line-clamp-2">
                                {product.name}
                              </span>
                            </div>
                          )}

                          {imgs.length > 1 && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-black">
                              {imgs.length} {lang === 'hi' ? 'फोटो' : 'Photos'}
                            </span>
                          )}

                          {ladiInCart > 0 && (
                            <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black shadow">
                              {ladiInCart} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                            </span>
                          )}

                          <span className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/60 text-white">
                            <ZoomIn className="w-3.5 h-3.5" />
                          </span>
                        </div>

                        {/* Product Name & ONLY Ladi Price */}
                        <div className="p-2.5">
                          <span className="text-[9px] font-bold text-slate-400 uppercase block truncate">
                            {product.category}
                          </span>
                          <h4 className="text-xs font-extrabold text-slate-900 dark:text-white line-clamp-2 mt-0.5 leading-snug">
                            {product.name}
                          </h4>
                          <div className="mt-1.5 flex items-baseline justify-between">
                            <div className="text-sm font-black text-emerald-700 dark:text-emerald-400">
                              ₹{product.salePricePiece.toLocaleString('en-IN')}
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 ml-0.5">
                                / {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Quick Add to Cart Button on Grid Card */}
                      <div
                        className="px-2.5 pb-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {ladiInCart > 0 ? (
                          <div className="flex items-center justify-between bg-white dark:bg-slate-800 border border-emerald-500 rounded-xl p-1">
                            <button
                              type="button"
                              onClick={() => handleDecrementLadi(product)}
                              className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-white font-black flex items-center justify-center active:scale-95"
                            >
                              -
                            </button>
                            <span className="text-xs font-black text-emerald-700 dark:text-emerald-300">
                              {ladiInCart} {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                            </span>
                            <button
                              type="button"
                              disabled={disableAdd}
                              onClick={() => onAddLadiToCart(product)}
                              className="w-7 h-7 rounded-lg bg-emerald-600 text-white font-black flex items-center justify-center active:scale-95"
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={disableAdd}
                            onClick={() => onAddLadiToCart(product)}
                            className={`w-full py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition active:scale-95 ${
                              disableAdd
                                ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-2xs'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'hi' ? 'कार्ट में जोड़ें' : 'Add to Cart'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* LIST VIEW - Shows ONLY Ladi Price */
              <div className="space-y-2">
                {filteredProducts.map((product) => {
                  const imgs = getProductImages(product);
                  const coverImg = imgs[0];
                  const ladiInCart = getProductCartLadi(product);
                  const isOutOfStock = product.totalPieces <= 0;
                  const disableAdd = isOutOfStock && !isOldPadBill;

                  return (
                    <div
                      key={product.id}
                      onClick={() => handleOpenProductFullView(product)}
                      className={`p-2.5 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer transition ${
                        ladiInCart > 0
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-2 border-emerald-500'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {/* Thumbnail */}
                      <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                        {coverImg ? (
                          <img
                            src={coverImg}
                            alt={product.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Package className="w-6 h-6 text-emerald-500" />
                        )}
                        {imgs.length > 1 && (
                          <span className="absolute top-0.5 left-0.5 px-1 rounded bg-black/75 text-white text-[8px] font-black">
                            {imgs.length}
                          </span>
                        )}
                      </div>

                      {/* Info & ONLY Ladi Price */}
                      <div className="min-w-0 flex-1">
                        <span className="text-[9px] font-bold text-slate-400 uppercase block">
                          {product.category}
                        </span>
                        <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          {product.name}
                        </h4>
                        {product.hindiName && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {product.hindiName}
                          </p>
                        )}
                        <div className="mt-1 text-sm font-black text-emerald-700 dark:text-emerald-400">
                          ₹{product.salePricePiece.toLocaleString('en-IN')}
                          <span className="text-[10px] font-bold text-slate-500 ml-1">
                            / {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                          </span>
                        </div>
                      </div>

                      {/* Add to Cart Controls */}
                      <div
                        className="shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {ladiInCart > 0 ? (
                          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-emerald-500 rounded-xl p-1">
                            <button
                              type="button"
                              onClick={() => handleDecrementLadi(product)}
                              className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-white font-black flex items-center justify-center"
                            >
                              -
                            </button>
                            <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 px-1">
                              {ladiInCart}L
                            </span>
                            <button
                              type="button"
                              disabled={disableAdd}
                              onClick={() => onAddLadiToCart(product)}
                              className="w-7 h-7 rounded-lg bg-emerald-600 text-white font-black flex items-center justify-center"
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={disableAdd}
                            onClick={() => onAddLadiToCart(product)}
                            className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1 transition active:scale-95 ${
                              disableAdd
                                ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{lang === 'hi' ? 'जोड़ें' : 'Add'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sticky Bottom Cart Summary Bar showing Total Ladi & Total Value */}
          <div className="fixed bottom-0 inset-x-0 z-30 p-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-2xl">
            <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                  <ShoppingCart className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase block">
                    {lang === 'hi'
                      ? 'कार्ट में कुल लड़ी व कुल राशि'
                      : 'Cart Total Ladi & Value'}
                  </span>
                  <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    {totalCartLadi} {lang === 'hi' ? 'लड़ी' : 'Ladi'} •{' '}
                    <span className="text-emerald-600 dark:text-emerald-400">
                      ₹{totalCartValue.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (cart.length > 0) {
                    onOpenCartDrawer();
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm shadow-md transition active:scale-95 flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>
                  {cart.length > 0
                    ? lang === 'hi'
                      ? `बिल / कार्ट देखें (${cart.length})`
                      : `View Bill Cart (${cart.length})`
                    : lang === 'hi'
                    ? 'बिलिंग पर लौटें'
                    : 'Back to Billing'}
                </span>
              </button>
            </div>
          </div>
        </>
      )}
    </div>,
    document.body
  );
};
