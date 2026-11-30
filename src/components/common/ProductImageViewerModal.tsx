import React, { useState, useRef, useEffect } from 'react';
import { BillItem, Product } from '../../types';
import {
  compressMultipleProductImages,
  generateProductStudioImages,
  getProductImages,
} from '../../utils/imageUtils';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Camera,
  Eye,
  EyeOff,
  Package,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Trash2,
  ShoppingCart,
  Plus,
  Minus,
  Layers,
} from 'lucide-react';

interface ProductImageViewerModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdateImage?: (
    product: Product,
    newImageOrImages: string | string[] | undefined
  ) => void;
  lang: 'hi' | 'en';
  initialIndex?: number;
  // Optional Billing Cart Integration inside Carousel
  cartItem?: BillItem;
  onAddLadiToCart?: (product: Product) => void;
  onAddBoxToCart?: (product: Product) => void;
  onUpdateCartQty?: (
    productId: string,
    cartonQty: number,
    pieceQty: number
  ) => void;
  onViewCart?: () => void;
}

export const ProductImageViewerModal: React.FC<ProductImageViewerModalProps> = ({
  product,
  isOpen,
  onClose,
  onUpdateImage,
  lang,
  initialIndex = 0,
  cartItem,
  onAddLadiToCart,
  onAddBoxToCart,
  onUpdateCartQty,
  onViewCart,
}) => {
  const [currentIndex, setCurrentIndex] = useState<number>(initialIndex);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [showPriceCard, setShowPriceCard] = useState<boolean>(true);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const images = getProductImages(product);

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(
        initialIndex >= 0 && initialIndex < Math.max(1, images.length)
          ? initialIndex
          : 0
      );
      setZoomLevel(1);
    }
  }, [isOpen, product?.id, initialIndex, images.length]);

  if (!isOpen || !product) return null;

  const safeIndex =
    images.length > 0 ? Math.min(currentIndex, images.length - 1) : 0;
  const currentImage = images[safeIndex];

  const handlePrev = () => {
    if (images.length <= 1) return;
    setZoomLevel(1);
    setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNext = () => {
    if (images.length <= 1) return;
    setZoomLevel(1);
    setCurrentIndex((prev) => (prev + 1) % images.length);
  };

  const handleToggleZoom = () => {
    setZoomLevel((prev) => (prev === 1 ? 1.8 : prev === 1.8 ? 2.5 : 1));
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !onUpdateImage) return;
    try {
      setIsUploading(true);
      const newUrls = await compressMultipleProductImages(files);
      if (newUrls.length > 0) {
        const merged = [...images, ...newUrls];
        onUpdateImage(product, merged);
        setCurrentIndex(images.length); // jump to first newly added image
      }
    } catch {
      // ignore error
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleGenerateStudioPhotos = () => {
    if (!onUpdateImage) return;
    const generated = generateProductStudioImages({
      name: product.name,
      hindiName: product.hindiName,
      category: product.category,
      packSize: product.packSize,
      salePriceCarton: product.salePriceCarton,
      salePricePiece: product.salePricePiece,
    });
    if (generated.length > 0) {
      const merged = [...images, ...generated];
      onUpdateImage(product, merged);
      setCurrentIndex(images.length);
    }
  };

  const handleDeleteCurrentPhoto = () => {
    if (!onUpdateImage || images.length === 0) return;
    const remaining = images.filter((_, idx) => idx !== safeIndex);
    onUpdateImage(product, remaining.length > 0 ? remaining : undefined);
    if (remaining.length === 0) {
      onClose();
    } else {
      setCurrentIndex(Math.max(0, safeIndex - 1));
    }
  };

  const hasBillingControls = Boolean(
    onAddLadiToCart || onAddBoxToCart || onUpdateCartQty
  );
  const currentBoxes = cartItem?.cartonQty || 0;
  const currentLadi = cartItem?.pieceQty || 0;
  const isInCart = currentBoxes > 0 || currentLadi > 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex flex-col justify-between animate-in fade-in duration-150"
      onClick={onClose}
    >
      {/* Top Action Bar */}
      <div
        className="p-3 flex items-center justify-between gap-2 bg-gradient-to-b from-black/90 to-transparent text-white z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
              {lang === 'hi'
                ? 'प्रोडक्ट फोटो कैरोसेल (Carousel View)'
                : 'Product Photo Carousel'}
            </span>
            {images.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-white text-[10px] font-black">
                {safeIndex + 1} / {images.length}
              </span>
            )}
          </div>
          <h3 className="text-sm font-black truncate">{product.name}</h3>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          {/* Toggle Price Card visibility */}
          <button
            type="button"
            onClick={() => setShowPriceCard(!showPriceCard)}
            className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center gap-1 transition"
          >
            {showPriceCard ? (
              <EyeOff className="w-3.5 h-3.5" />
            ) : (
              <Eye className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {showPriceCard
                ? lang === 'hi'
                  ? 'भाव छुपाएं'
                  : 'Hide Info'
                : lang === 'hi'
                ? 'भाव दिखाएं'
                : 'Show Info'}
            </span>
          </button>

          {/* Add / Generate Photos if callback provided */}
          {onUpdateImage && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFilesSelected}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFilesSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-xl bg-blue-600/85 hover:bg-blue-600 text-white text-[11px] font-bold flex items-center gap-1 transition"
                title={
                  lang === 'hi'
                    ? 'गैलरी या कैमरे से एक या कई फोटो जोड़ें'
                    : 'Add one or multiple photos'
                }
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? '+ फोटो' : '+ Photo'}</span>
              </button>

              <button
                type="button"
                onClick={handleGenerateStudioPhotos}
                className="px-2.5 py-1.5 rounded-xl bg-purple-600/85 hover:bg-purple-600 text-white text-[11px] font-bold flex items-center gap-1 transition"
                title={
                  lang === 'hi'
                    ? '3 स्टूडियो प्रोडक्ट कार्ड फोटो ऑटो-जनरेट करें'
                    : 'Auto-generate 3 studio product cards'
                }
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'जनरेट' : 'Generate'}</span>
              </button>

              {images.length > 0 && (
                <button
                  type="button"
                  onClick={handleDeleteCurrentPhoto}
                  className="p-1.5 rounded-xl bg-red-600/75 hover:bg-red-600 text-white transition"
                  title={lang === 'hi' ? 'यह फोटो हटाएं' : 'Delete this photo'}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition active:scale-95"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center Carousel Stage */}
      <div
        className="relative flex-1 overflow-hidden flex items-center justify-center p-3 select-none"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchStartX === null) return;
          const deltaX = e.changedTouches[0].clientX - touchStartX;
          if (Math.abs(deltaX) > 45) {
            if (deltaX < 0) handleNext();
            else handlePrev();
          }
          setTouchStartX(null);
        }}
      >
        {/* Left Navigation Button */}
        {images.length > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            className="absolute left-3 z-20 p-2.5 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/20 shadow-xl transition active:scale-90"
            title={lang === 'hi' ? 'पिछली फोटो' : 'Previous photo'}
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        {currentImage ? (
          <div
            onClick={handleToggleZoom}
            className={`relative flex items-center justify-center cursor-zoom-in transition-transform duration-200 ${
              zoomLevel === 1.8
                ? 'scale-[1.65]'
                : zoomLevel === 2.5
                ? 'scale-[2.25]'
                : 'scale-100'
            }`}
          >
            <img
              src={currentImage}
              alt={`${product.name} - ${safeIndex + 1}`}
              className="max-h-[48vh] sm:max-h-[54vh] max-w-[90vw] w-auto h-auto object-contain rounded-2xl shadow-2xl border border-white/15 bg-white"
            />
          </div>
        ) : (
          <div className="bg-slate-900/90 border border-slate-700 rounded-2xl p-6 text-center max-w-sm space-y-3 text-white">
            <Layers className="w-10 h-10 text-blue-400 mx-auto" />
            <p className="text-sm font-black">
              {lang === 'hi'
                ? 'अभी इस प्रोडक्ट की कोई फोटो नहीं है'
                : 'No photos added for this product yet'}
            </p>
            {onUpdateImage && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1.5"
                >
                  <Camera className="w-4 h-4" />
                  <span>
                    {lang === 'hi' ? 'फोटो अपलोड / कैमरा' : 'Upload / Camera'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleGenerateStudioPhotos}
                  className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {lang === 'hi'
                      ? '3 स्टूडियो फोटो जनरेट करें'
                      : 'Generate 3 Studio Photos'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Right Navigation Button */}
        {images.length > 1 && (
          <button
            type="button"
            onClick={handleNext}
            className="absolute right-3 z-20 p-2.5 rounded-full bg-black/65 hover:bg-black/85 text-white border border-white/20 shadow-xl transition active:scale-90"
            title={lang === 'hi' ? 'अगली फोटो' : 'Next photo'}
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Bottom Carousel Thumbnails + Price Card + Direct Billing Add-to-Cart Bar */}
      <div
        className="p-3 sm:p-4 space-y-2.5 bg-gradient-to-t from-black/95 via-black/85 to-transparent z-10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Multi-Photo Thumbnail Strip & Zoom Bar */}
        <div className="flex items-center justify-between gap-2 max-w-md mx-auto">
          {images.length > 1 ? (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {images.map((imgUrl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setZoomLevel(1);
                    setCurrentIndex(idx);
                  }}
                  className={`relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition ${
                    idx === safeIndex
                      ? 'border-emerald-400 scale-105 shadow-lg shadow-emerald-500/20'
                      : 'border-white/20 opacity-60 hover:opacity-100'
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt={`Thumb ${idx + 1}`}
                    className="w-full h-full object-cover bg-white"
                  />
                  <span className="absolute bottom-0 right-0 px-1 bg-black/75 text-[9px] font-black text-white rounded-tl">
                    {idx + 1}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div />
          )}

          {/* Compact Zoom Controls */}
          {currentImage && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setZoomLevel(1)}
                disabled={zoomLevel <= 1}
                className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white transition"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleToggleZoom}
                className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-black"
              >
                {Math.round(zoomLevel * 100)}%
              </button>
              <button
                type="button"
                onClick={handleToggleZoom}
                className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoomLevel !== 1 && (
                <button
                  type="button"
                  onClick={() => setZoomLevel(1)}
                  className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Customer Showcase Details Card + Direct Add to Cart Bar */}
        {showPriceCard && (
          <div className="max-w-md mx-auto bg-slate-900/95 border border-slate-700/80 rounded-2xl p-3 text-white shadow-2xl space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h4 className="text-sm sm:text-base font-black text-white">
                    {product.name}
                  </h4>
                  {product.category && (
                    <span className="px-2 py-0.5 rounded-md bg-blue-500/20 border border-blue-400/30 text-blue-300 text-[10px] font-bold">
                      {product.category}
                    </span>
                  )}
                </div>
                {product.hindiName && (
                  <p className="text-xs text-slate-300 font-semibold mt-0.5">
                    {product.hindiName}
                  </p>
                )}
              </div>

              <span className="px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-black shrink-0 flex items-center gap-1">
                <Package className="w-3.5 h-3.5" />
                <span>1 Box = {product.packSize} Ladi</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800">
              <div className="bg-slate-800/90 rounded-xl p-2 border border-slate-700">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">
                  {lang === 'hi' ? 'बॉक्स भाव (Box Price)' : 'Full Box Price'}
                </span>
                <span className="text-sm sm:text-base font-black text-emerald-400">
                  ₹{product.salePriceCarton.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-slate-400 block">
                  ({product.packSize} {lang === 'hi' ? 'लड़ी का बॉक्स' : 'Ladi / Box'})
                </span>
              </div>

              <div className="bg-slate-800/90 rounded-xl p-2 border border-slate-700">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">
                  {lang === 'hi' ? 'खुली लड़ी भाव (Ladi Price)' : 'Single Ladi Price'}
                </span>
                <span className="text-sm sm:text-base font-black text-amber-300">
                  ₹{product.salePricePiece.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-slate-400 block">
                  ({lang === 'hi' ? 'प्रति 1 लड़ी' : 'Per 1 Ladi'})
                </span>
              </div>
            </div>

            {/* Direct Add to Cart Bar inside Carousel when opened from Billing */}
            {hasBillingControls && (
              <div className="pt-2 border-t border-slate-800 space-y-2">
                {!isInCart ? (
                  <div className="grid grid-cols-2 gap-2">
                    {onAddLadiToCart && (
                      <button
                        type="button"
                        onClick={() => onAddLadiToCart(product)}
                        className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-900/40 active:scale-95 transition"
                      >
                        <ShoppingCart className="w-4 h-4" />
                        <span>
                          {lang === 'hi'
                            ? '+1 लड़ी कार्ट में जोड़ें'
                            : 'Add +1 Ladi to Cart'}
                        </span>
                      </button>
                    )}
                    {onAddBoxToCart && (
                      <button
                        type="button"
                        onClick={() => onAddBoxToCart(product)}
                        className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-blue-900/40 active:scale-95 transition"
                      >
                        <Package className="w-4 h-4" />
                        <span>
                          {lang === 'hi'
                            ? '+1 बॉक्स कार्ट में जोड़ें'
                            : 'Add +1 Box to Cart'}
                        </span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="bg-emerald-950/60 border border-emerald-500/40 rounded-xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-emerald-300 flex items-center gap-1.5">
                        <ShoppingCart className="w-3.5 h-3.5" />
                        {lang === 'hi'
                          ? `कार्ट में जुड़ा है: ${currentBoxes} बॉक्स, ${currentLadi} लड़ी`
                          : `In Cart: ${currentBoxes} Box, ${currentLadi} Ladi`}
                      </span>
                      <span className="text-xs font-black text-white bg-emerald-600/40 px-2 py-0.5 rounded-lg">
                        ₹{(cartItem?.totalAmount || 0).toLocaleString('en-IN')}
                      </span>
                    </div>

                    {onUpdateCartQty && (
                      <div className="grid grid-cols-2 gap-2">
                        {/* Box Stepper */}
                        <div className="flex items-center justify-between bg-slate-900/90 border border-slate-700 rounded-xl p-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCartQty(
                                product.id,
                                Math.max(0, currentBoxes - 1),
                                currentLadi
                              )
                            }
                            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <div className="text-center">
                            <span className="text-xs font-black text-blue-300 block leading-none">
                              {currentBoxes}
                            </span>
                            <span className="text-[9px] font-bold text-slate-400">
                              {lang === 'hi' ? 'बॉक्स' : 'Box'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCartQty(
                                product.id,
                                currentBoxes + 1,
                                currentLadi
                              )
                            }
                            className="w-7 h-7 rounded-lg bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Ladi Stepper */}
                        <div className="flex items-center justify-between bg-slate-900/90 border border-slate-700 rounded-xl p-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCartQty(
                                product.id,
                                currentBoxes,
                                Math.max(0, currentLadi - 1)
                              )
                            }
                            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <div className="text-center">
                            <span className="text-xs font-black text-emerald-300 block leading-none">
                              {currentLadi}
                            </span>
                            <span className="text-[9px] font-bold text-slate-400">
                              {lang === 'hi' ? 'लड़ी' : 'Ladi'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateCartQty(
                                product.id,
                                currentBoxes,
                                currentLadi + 1
                              )
                            }
                            className="w-7 h-7 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {onViewCart && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onViewCart();
                        }}
                        className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition"
                      >
                        {lang === 'hi'
                          ? 'बिल / कार्ट देखें →'
                          : 'Proceed to Bill / Cart →'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
