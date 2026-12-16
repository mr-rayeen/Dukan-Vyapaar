import React, { useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import {
  ArrowLeft,
  Download,
  Smartphone,
  CheckCircle,
  Share2,
  PlusSquare,
  Copy,
  Check,
  QrCode,
  ExternalLink,
  ShieldCheck,
  FileDown,
} from 'lucide-react';

interface ApkDownloadScreenProps {
  onBack: () => void;
  lang: 'hi' | 'en';
}

export const ApkDownloadScreen: React.FC<ApkDownloadScreenProps> = ({
  onBack,
  lang,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installSuccess, setInstallSuccess] = useState(false);
  const [copiedType, setCopiedType] = useState<'dev' | 'pre' | null>(null);
  const [downloadingLauncher, setDownloadingLauncher] = useState(false);

  const currentOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://ais-dev-keszuztslacjj6fe73osqn-933720006345.asia-east1.run.app';

  const devUrl = currentOrigin.includes('ais-pre-')
    ? currentOrigin.replace('ais-pre-', 'ais-dev-')
    : currentOrigin;

  const publicShareUrl = currentOrigin.includes('ais-dev-')
    ? currentOrigin.replace('ais-dev-', 'ais-pre-')
    : 'https://ais-pre-keszuztslacjj6fe73osqn-933720006345.asia-east1.run.app';

  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data=${encodeURIComponent(
    currentOrigin
  )}`;

  const handleInstallClick = async () => {
    const success = await install();
    if (success) {
      setInstallSuccess(true);
    }
  };

  const handleCopyUrl = async (urlToCopy: string, type: 'dev' | 'pre') => {
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2500);
    } catch {
      const input = document.createElement('input');
      input.value = urlToCopy;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2500);
    }
  };

  const handleShareWhatsApp = () => {
    const msg =
      lang === 'hi'
        ? `*ShopSync Mobile App (APK)* 📲\nअपने फोन के Chrome ब्राउज़र में यह लिंक खोलें और "Install App" पर टैप करें:\n\n1. Direct Link: ${devUrl}\n2. Shared Link: ${publicShareUrl}`
        : `*ShopSync Mobile App (APK)* 📲\nOpen this link in Chrome on your Android phone and tap "Install App":\n\n1. Direct Link: ${devUrl}\n2. Shared Link: ${publicShareUrl}`;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    const a = document.createElement('a');
    a.href = waUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const handleDownloadInstallerPackage = () => {
    setDownloadingLauncher(true);
    const htmlContent = `<!DOCTYPE html>
<html lang="hi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <meta name="theme-color" content="#2563eb" />
  <title>ShopSync App Installer</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 24px; max-width: 420px; width: 100%; padding: 28px 24px; text-align: center; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5); }
    .logo { width: 72px; height: 72px; background: linear-gradient(135deg, #2563eb, #7c3aed); border-radius: 20px; margin: 0 auto 16px; display: flex; align-items: center; justify-content: center; font-size: 30px; font-weight: 900; color: white; }
    h1 { font-size: 22px; font-weight: 800; margin-bottom: 6px; color: #ffffff; }
    p.sub { font-size: 13px; color: #94a3b8; margin-bottom: 20px; }
    .steps { background: #0f172a; border-radius: 16px; padding: 16px; text-align: left; margin-bottom: 20px; border: 1px solid #334155; font-size: 13px; line-height: 1.6; color: #cbd5e1; }
    .steps strong { color: #60a5fa; }
    .btn { display: block; width: 100%; background: linear-gradient(135deg, #2563eb, #7c3aed); color: white; font-weight: 800; font-size: 14px; padding: 14px 18px; border-radius: 14px; text-decoration: none; margin-bottom: 10px; }
    .btn-sec { display: block; width: 100%; background: #334155; color: #e2e8f0; font-weight: 700; font-size: 13px; padding: 12px 18px; border-radius: 14px; text-decoration: none; }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo">SS</div>
    <h1>ShopSync App</h1>
    <p class="sub">Smart Commerce. Seamless Sync.</p>
    <div class="steps">
      <p><strong>फोन में APK ऐप की तरह इनस्टॉल करने के लिए:</strong></p>
      <p>1. नीचे दिए हरे बटन पर टैप करके ऐप खोलें।</p>
      <p>2. Chrome के ऊपर कोने में <strong>3 डॉट्स (⋮)</strong> पर टैप करें।</p>
      <p>3. <strong>"Install app" (ऐप इंस्टॉल करें)</strong> या <strong>"Add to Home screen"</strong> चुनें।</p>
    </div>
    <a class="btn" href="${devUrl}">🚀 Open Active App Link (Direct)</a>
    <a class="btn-sec" href="${publicShareUrl}">🌐 Open Shared Public Link</a>
  </div>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ShopSync_App_Installer.html';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setTimeout(() => setDownloadingLauncher(false), 1200);
  };

  return (
    <div className="space-y-4 pb-24 text-xs">
      {/* Top Full-Page Navigation Bar */}
      <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3 shadow-2xs">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 bg-slate-100 dark:bg-slate-700/70 px-3 py-2 rounded-xl active:scale-95 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{lang === 'hi' ? 'मेन्यू पर वापस' : 'Back to Menu'}</span>
        </button>
        <div className="text-right">
          <h2 className="text-sm font-black text-slate-900 dark:text-white leading-tight">
            {lang === 'hi' ? 'मोबाइल APK / ऐप डाउनलोड' : 'Mobile APK / App Install'}
          </h2>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
            {lang === 'hi' ? '100% ऑफलाइन सपोर्ट' : '100% Offline Support'}
          </p>
        </div>
      </div>

      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-800 p-4 rounded-2xl text-white shadow-md">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 bg-[#000314] rounded-xl shadow-md overflow-hidden ring-1 ring-white/25 flex items-center justify-center shrink-0">
            <img src="/assets/aistudio/IMG-20261216-WA1427_35e19dd6.jpg" alt="ShopSync Logo" className="w-full h-full object-cover" />
          </div>
          <div>
            <span className="px-2 py-0.5 bg-emerald-400/20 border border-emerald-300/30 rounded-full text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">
              Android WebAPK & iOS
            </span>
            <h3 className="text-base font-black mt-0.5">
              {lang === 'hi' ? 'फोन में ऐप इनस्टॉल करें (APK)' : 'Install Mobile App (APK)'}
            </h3>
            <p className="text-[11px] text-emerald-100">
              {lang === 'hi'
                ? 'बिना Play Store के सीधा अपने फोन में इनस्टॉल करें'
                : 'Install directly on your phone without Play Store'}
            </p>
          </div>
        </div>
      </div>

      {installSuccess || isInstalled ? (
        <div className="text-center py-6 space-y-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4">
          <CheckCircle className="w-12 h-12 text-emerald-600 dark:text-emerald-400 mx-auto" />
          <h4 className="font-black text-slate-900 dark:text-white text-base">
            {lang === 'hi' ? 'ऐप आपके फोन में इनस्टॉल हो चुका है!' : 'App Installed on Your Phone!'}
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {lang === 'hi'
              ? 'अब आप अपने फोन की होम स्क्रीन पर ShopSync आइकन से सीधे ऐप चला सकते हैं।'
              : "You can now open ShopSync directly from your phone's Home Screen."}
          </p>
        </div>
      ) : (
        <>
          {/* Direct 1-Tap Install if supported */}
          {isInstallable && (
            <div className="bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-500 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-black text-emerald-950 dark:text-emerald-100 text-xs block">
                    {lang === 'hi' ? '1-टैप एंड्रॉइड WebAPK इंस्टॉलेशन तैयार है!' : '1-Tap Android WebAPK Ready!'}
                  </span>
                  <span className="text-[11px] text-emerald-800 dark:text-emerald-300">
                    {lang === 'hi'
                      ? 'नीचे बटन दबाते ही यह ऐप आपके फोन में असली APK की तरह इनस्टॉल हो जाएगा।'
                      : 'Tap below to install directly into your phone app drawer.'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleInstallClick}
                className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl font-black text-sm shadow-md shadow-emerald-600/30 flex items-center justify-center gap-2 transition"
              >
                <Download className="w-4 h-4" />
                <span>
                  {lang === 'hi' ? 'अभी फोन में इनस्टॉल करें (Install App)' : 'Install App on Phone Now'}
                </span>
              </button>
            </div>
          )}

          {/* Portable App Installer File Download */}
          <div className="bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 space-y-3 shadow-2xs">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <FileDown className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-black text-slate-900 dark:text-white text-xs">
                  {lang === 'hi'
                    ? 'पोर्टेबल ऐप इंस्टॉलर फ़ाइल डाउनलोड करें'
                    : 'Download Portable App Installer File'}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {lang === 'hi'
                    ? 'यह फ़ाइल आपके फोन के Downloads फोल्डर में सेव हो जाएगी। इसे कभी भी खोलकर आप वन-टैप में ऐप चला या इनस्टॉल कर सकते हैं।'
                    : 'Saves a standalone installer launcher directly to your phone Downloads folder.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadInstallerPackage}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-black text-xs rounded-xl shadow-xs flex items-center justify-center gap-2 transition"
            >
              <Download className="w-4 h-4" />
              <span>
                {downloadingLauncher
                  ? lang === 'hi'
                    ? 'डाउनलोड हो रहा है...'
                    : 'Downloading Installer...'
                  : lang === 'hi'
                  ? 'इंस्टॉलर फ़ाइल डाउनलोड करें (Download APK Launcher)'
                  : 'Download App Installer File'}
              </span>
            </button>
          </div>

          {/* App Links & QR Code */}
          <div className="bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h4 className="font-black text-xs text-slate-900 dark:text-white">
                {lang === 'hi' ? 'मोबाइल लिंक व QR कोड' : 'Mobile Links & QR Code'}
              </h4>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-emerald-700 dark:text-emerald-400 block">
                {lang === 'hi' ? '1. Direct Active Link:' : '1. Direct Active Link:'}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={devUrl}
                  className="flex-1 bg-emerald-50/60 dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded-lg px-2.5 py-2 text-[11px] font-mono text-slate-800 dark:text-slate-200 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleCopyUrl(devUrl, 'dev')}
                  className={`px-2.5 py-2 rounded-lg font-extrabold text-xs flex items-center gap-1 shrink-0 transition ${
                    copiedType === 'dev'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white'
                  }`}
                >
                  {copiedType === 'dev' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedType === 'dev' ? 'Copied' : 'Copy'}</span>
                </button>
                <a
                  href={devUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-lg flex items-center gap-1 shrink-0 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open</span>
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-2xs transition"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'ऐप लिंक WhatsApp पर भेजें' : 'Send App Link to WhatsApp'}</span>
            </button>

            <div className="flex items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-700">
              <img
                src={qrCodeUrl}
                alt="Scan QR to install on phone"
                className="w-20 h-20 rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-white shrink-0"
              />
              <div className="space-y-1">
                <span className="font-extrabold text-slate-800 dark:text-slate-200 text-xs flex items-center gap-1">
                  <QrCode className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{lang === 'hi' ? 'फोन कैमरे से QR स्कैन करें' : 'Scan QR with Phone Camera'}</span>
                </span>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {lang === 'hi'
                    ? 'Chrome में खुलने के बाद ऊपर (⋮) मेन्यू दबाएं और "Install app" या "Add to Home screen" चुनें।'
                    : 'Once open in Chrome, tap the (⋮) menu at top-right and select "Install app" or "Add to Home screen".'}
                </p>
              </div>
            </div>

            {isIOS && (
              <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl p-3 space-y-1">
                <h4 className="font-bold text-xs text-blue-950 dark:text-blue-200">iPhone / iPad (Safari):</h4>
                <p className="text-[11px] text-blue-800 dark:text-blue-300">
                  1. Tap <Share2 className="w-3.5 h-3.5 inline" /> <strong>Share</strong> → 2. Tap{' '}
                  <PlusSquare className="w-3.5 h-3.5 inline" /> <strong>Add to Home Screen</strong>.
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
