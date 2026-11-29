import React, { useState, useRef } from 'react';
import { Product } from '../../types';
import { compressProductImage } from '../../utils/imageUtils';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Camera,
  Eye,
  EyeOff,
  Package,
  Tag,
} from 'lucide-react';

interface ProductImageViewerModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdateImage?: (product: Product, newImageDataUrl: string | undefined) => void;
  lang: 'hi' | 'en';
}

export const ProductImageViewerModal: React.FC<ProductImageViewerModalProps> = ({
  product,
  isOpen,
  onClose,
  onUpdateImage,
  lang,
}) => {
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [showPriceCard, setShowPriceCard] = useState<boolean>(true);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen || !product || !product.image) return null;

  const handleToggleZoom = () => {
    setZoomLevel((prev) => (prev === 1 ? 1.8 : prev === 1.8 ? 2.5 : 1));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateImage) return;
    try {
      setIsUploading(true);
      const dataUrl = await compressProductImage(file);
      onUpdateImage(product, dataUrl);
    } catch {
      // ignore error
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex flex-col justify-between animate-in fade-in duration-150"
      onClick={onClose}
    >
      {/* Top Action Bar */}
      <div
        className="p-3.5 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 to-transparent text-white z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex-1">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400 block">
            {lang === 'hi' ? 'ग्राहक डिस्प्ले (Customer View)' : 'Customer Product Showcase'}
          </span>
          <h3 className="text-sm font-black truncate">{product.name}</h3>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Toggle Price Card visibility for customer */}
          <button
            type="button"
            onClick={() => setShowPriceCard(!showPriceCard)}
            className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center gap-1 transition"
            title={lang === 'hi' ? 'भाव छुपाएं / दिखाएं' : 'Toggle Price Card'}
          >
            {showPriceCard ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showPriceCard ? (lang === 'hi' ? 'भाव छुपाएं' : 'Hide Info') : (lang === 'hi' ? 'भाव दिखाएं' : 'Show Info')}</span>
          </button>

          {/* Change Photo button if callback provided */}
          {onUpdateImage && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-xl bg-blue-600/80 hover:bg-blue-600 text-white text-[11px] font-bold flex items-center gap-1 transition"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'बदलें' : 'Change'}</span>
              </button>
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

      {/* Center Zoomable Product Image */}
      <div
        className="flex-1 overflow-auto flex items-center justify-center p-4 select-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          onClick={handleToggleZoom}
          className="relative flex items-center justify-center cursor-zoom-in transition-transform duration-200"
          style={{
            transform: `scale(${zoomLevel})`,
            transformOrigin: 'center center',
          }}
        >
          <img
            src={product.image}
            alt={product.name}
            className="max-h-[64vh] max-w-[92vw] w-auto h-auto object-contain rounded-2xl shadow-2xl border border-white/15 bg-white"
          />
        </div>
      </div>

      {/* Floating Zoom Controls & Customer Product Details Card */}
      <div
        className="p-4 space-y-3 bg-gradient-to-t from-black/90 via-black/70 to-transparent z-10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Zoom Pill Controls */}
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setZoomLevel((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
            disabled={zoomLevel <= 1}
            className="p-2 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white transition"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleToggleZoom}
            className="px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-black"
          >
            {Math.round(zoomLevel * 100)}% {lang === 'hi' ? '(टैप कर ज़ूम करें)' : '(Tap to Zoom)'}
          </button>
          <button
            type="button"
            onClick={() => setZoomLevel((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
            disabled={zoomLevel >= 3}
            className="p-2 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white transition"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          {zoomLevel !== 1 && (
            <button
              type="button"
              onClick={() => setZoomLevel(1)}
              className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
              title="Reset Zoom"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Customer Showcase Details Card */}
        {showPriceCard && (
          <div className="max-w-md mx-auto bg-slate-900/95 border border-slate-700/80 rounded-2xl p-3.5 text-white shadow-2xl space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h4 className="text-base font-black text-white">{product.name}</h4>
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
              <div className="bg-slate-800/90 rounded-xl p-2.5 border border-slate-700">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">
                  {lang === 'hi' ? 'बॉक्स भाव (Box Price)' : 'Full Box Price'}
                </span>
                <span className="text-base font-black text-emerald-400">
                  ₹{product.salePriceCarton.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-slate-400 block">
                  ({product.packSize} {lang === 'hi' ? 'लड़ी का बॉक्स' : 'Ladi / Box'})
                </span>
              </div>

              <div className="bg-slate-800/90 rounded-xl p-2.5 border border-slate-700">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">
                  {lang === 'hi' ? 'खुली लड़ी भाव (Ladi Price)' : 'Single Ladi Price'}
                </span>
                <span className="text-base font-black text-amber-300">
                  ₹{product.salePricePiece.toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-slate-400 block">
                  ({lang === 'hi' ? 'प्रति 1 लड़ी' : 'Per 1 Ladi'})
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
