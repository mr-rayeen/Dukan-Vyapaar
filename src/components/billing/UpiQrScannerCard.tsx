import React, { useState, useEffect } from 'react';
import { ShopSettings } from '../../types';
import {
  getCleanQrDataUrl,
  getDynamicUpiQrImageUrl,
} from '../../utils/upiQrUtils';
import { PROVIDED_UPI_QR_PATH } from '../../utils/storage';
import {
  QrCode,
  Maximize2,
  X,
  Copy,
  Check,
  Sparkles,
  Image as ImageIcon,
  ShieldCheck,
} from 'lucide-react';

interface UpiQrScannerCardProps {
  settings: ShopSettings;
  amount?: number;
  billNumber?: string;
  lang: 'hi' | 'en';
  compact?: boolean;
  onClose?: () => void;
}

export const UpiQrScannerCard: React.FC<UpiQrScannerCardProps> = ({
  settings,
  amount = 0,
  billNumber,
  lang,
  compact = false,
  onClose,
}) => {
  const [cleanQrUrl, setCleanQrUrl] = useState<string>('');
  const [qrMode, setQrMode] = useState<'provided' | 'original_card' | 'dynamic_amount'>('provided');
  const [isFullscreenOpen, setIsFullscreenOpen] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const upiId = settings.upiId || '9044432619@pz';
  const payeeName = settings.upiPayeeName || 'SALMAN (HDFC BANK LTD)';
  const rawQrPath = settings.customQrImage || PROVIDED_UPI_QR_PATH;

  useEffect(() => {
    let active = true;
    getCleanQrDataUrl(settings).then((url) => {
      if (active) setCleanQrUrl(url);
    });
    return () => {
      active = false;
    };
  }, [settings]);

  const dynamicQrUrl = getDynamicUpiQrImageUrl(
    settings,
    amount > 0 ? amount : undefined,
    billNumber
  );

  const handleCopyUpi = () => {
    navigator.clipboard.writeText(upiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  return (
    <>
      <div className="rounded-2xl border-2 border-blue-300 dark:border-blue-800 bg-gradient-to-br from-blue-50/90 via-white to-indigo-50/80 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/40 p-3 shadow-xs space-y-2.5">
        {/* Top Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <QrCode className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h4 className="text-xs font-black text-slate-900 dark:text-white truncate">
                  {lang === 'hi' ? 'UPI स्कैन कर पेमेंट लें' : 'Scan & Pay via UPI QR'}
                </h4>
                <span className="px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[9px] font-black flex items-center gap-0.5 shrink-0">
                  <ShieldCheck className="w-2.5 h-2.5" /> HDFC
                </span>
              </div>
              <p className="text-[10px] font-bold text-blue-700 dark:text-blue-300 truncate">
                {payeeName} • {upiId}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsFullscreenOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-extrabold flex items-center gap-1 shrink-0 shadow-2xs active:scale-95 transition"
            >
              <Maximize2 className="w-3 h-3" />
              <span>{lang === 'hi' ? 'बड़ा QR दिखाएं' : 'Big QR'}</span>
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition"
                title={lang === 'hi' ? 'QR छुपाएं' : 'Hide QR'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-3 gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl text-[10px] font-extrabold">
          <button
            type="button"
            onClick={() => setQrMode('provided')}
            className={`py-1.5 px-1.5 rounded-lg transition truncate ${
              qrMode === 'provided'
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'hi' ? 'आपका QR (Clean)' : 'Your QR'}
          </button>
          <button
            type="button"
            onClick={() => setQrMode('original_card')}
            className={`py-1.5 px-1.5 rounded-lg transition truncate ${
              qrMode === 'original_card'
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'hi' ? 'HDFC कार्ड फोटो' : 'Full Card'}
          </button>
          <button
            type="button"
            onClick={() => setQrMode('dynamic_amount')}
            className={`py-1.5 px-1.5 rounded-lg transition truncate ${
              qrMode === 'dynamic_amount'
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {amount > 0
              ? lang === 'hi'
                ? `₹${amount} ऑटो QR`
                : `₹${amount} QR`
              : lang === 'hi'
              ? 'डायनामिक QR'
              : 'Dynamic QR'}
          </button>
        </div>

        {/* QR Code Display Box */}
        <div className="flex flex-col items-center justify-center bg-white rounded-2xl p-3 border border-slate-200 shadow-inner">
          {amount > 0 && (
            <div className="mb-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 font-black text-xs flex items-center gap-1">
              <span>{lang === 'hi' ? 'देय राशि (Payable):' : 'Payable Amount:'}</span>
              <span className="text-sm text-emerald-700">
                ₹{amount.toLocaleString('en-IN')}
              </span>
            </div>
          )}

          <div
            onClick={() => setIsFullscreenOpen(true)}
            className="cursor-pointer group relative flex items-center justify-center"
            title={lang === 'hi' ? 'बड़ा देखने के लिए टैप करें' : 'Tap to enlarge QR'}
          >
            {qrMode === 'original_card' ? (
              <img
                src={rawQrPath}
                alt="HDFC UPI QR Card"
                className={`${
                  compact ? 'max-h-52' : 'max-h-64'
                } w-auto rounded-xl border border-slate-200 object-contain shadow-xs`}
              />
            ) : qrMode === 'dynamic_amount' ? (
              <img
                src={dynamicQrUrl}
                alt="Dynamic Amount UPI QR"
                className={`${
                  compact ? 'w-40 h-40' : 'w-48 h-48'
                } object-contain rounded-xl`}
              />
            ) : (
              <img
                src={cleanQrUrl || rawQrPath}
                alt="UPI QR Code"
                className={`${
                  compact ? 'w-44 h-44' : 'w-52 h-52'
                } object-contain rounded-xl`}
              />
            )}
          </div>

          <div className="mt-2 flex items-center justify-between w-full pt-2 border-t border-slate-100 text-[11px]">
            <div className="text-left">
              <span className="text-[9px] font-bold text-slate-400 uppercase block">
                {payeeName}
              </span>
              <span className="font-mono font-black text-slate-800 text-xs">
                {upiId}
              </span>
            </div>

            <button
              type="button"
              onClick={handleCopyUpi}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-[10px] flex items-center gap-1 transition"
            >
              {copiedUpi ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600" />
                  <span className="text-emerald-700">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy UPI</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Customer-Facing QR Display Modal */}
      {isFullscreenOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setIsFullscreenOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl p-5 text-slate-900 shadow-2xl space-y-3 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="text-left">
                <span className="text-[10px] font-black uppercase text-blue-600 block">
                  {settings.shopName}
                </span>
                <h3 className="text-base font-black text-slate-900">
                  {payeeName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFullscreenOpen(false)}
                className="p-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {amount > 0 && (
              <div className="py-2 px-4 rounded-2xl bg-emerald-50 border-2 border-emerald-400">
                <span className="text-[10px] font-extrabold uppercase text-emerald-700 block">
                  {lang === 'hi' ? 'ग्राहक द्वारा देय कुल राशि' : 'Total Bill Amount to Pay'}
                </span>
                <span className="text-2xl font-black text-emerald-800">
                  ₹{amount.toLocaleString('en-IN')}
                </span>
              </div>
            )}

            <div className="flex items-center justify-center p-2 bg-white rounded-2xl border-2 border-slate-200">
              {qrMode === 'original_card' ? (
                <img
                  src={rawQrPath}
                  alt="Full UPI Card"
                  className="max-h-[58vh] w-auto object-contain rounded-xl"
                />
              ) : qrMode === 'dynamic_amount' ? (
                <img
                  src={dynamicQrUrl}
                  alt="Dynamic UPI QR"
                  className="w-64 h-64 object-contain"
                />
              ) : (
                <img
                  src={cleanQrUrl || rawQrPath}
                  alt="Clean UPI QR"
                  className="w-64 h-64 object-contain"
                />
              )}
            </div>

            <div className="bg-slate-100 rounded-xl p-2.5 flex items-center justify-between">
              <div className="text-left">
                <span className="text-[10px] font-bold text-slate-500 block">
                  UPI ID (GPay / PhonePe / Paytm / PayZapp)
                </span>
                <span className="font-mono font-black text-sm text-slate-900">
                  {upiId}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyUpi}
                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-extrabold text-xs flex items-center gap-1"
              >
                {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setQrMode('provided')}
                className={`py-2 rounded-xl text-[11px] font-extrabold border ${
                  qrMode === 'provided'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <QrCode className="w-3.5 h-3.5 inline mr-1" />
                {lang === 'hi' ? 'क्लीन QR' : 'Clean QR'}
              </button>
              <button
                type="button"
                onClick={() => setQrMode('original_card')}
                className={`py-2 rounded-xl text-[11px] font-extrabold border ${
                  qrMode === 'original_card'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 inline mr-1" />
                {lang === 'hi' ? 'पूरा कार्ड' : 'Full Card'}
              </button>
              <button
                type="button"
                onClick={() => setQrMode('dynamic_amount')}
                className={`py-2 rounded-xl text-[11px] font-extrabold border ${
                  qrMode === 'dynamic_amount'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 inline mr-1" />
                {lang === 'hi' ? 'अमाउंट QR' : 'Amount QR'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
