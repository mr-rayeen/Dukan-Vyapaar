import React, { useState, useRef, useEffect } from 'react';
import {
  Bill,
  Expense,
  Product,
  ShopSettings,
  StockMovement,
  SupplierPurchase,
} from '../../types';
import {
  AppBackupPayload,
  createBackupPayload,
  parseAndValidateBackupJson,
  PROVIDED_UPI_QR_PATH,
} from '../../utils/storage';
import { UpiQrScannerCard } from '../billing/UpiQrScannerCard';
import { showToast } from '../common/ToastProvider';
import {
  ArrowLeft,
  Store,
  Save,
  RotateCcw,
  Download,
  Upload,
  FileJson,
  ReceiptText,
  CheckCircle2,
  AlertTriangle,
  User,
  Phone,
  MapPin,
  FileText,
  CreditCard,
  Sparkles,
  QrCode,
} from 'lucide-react';

interface ProfileScreenProps {
  settings: ShopSettings;
  products: Product[];
  bills: Bill[];
  purchases: SupplierPurchase[];
  expenses: Expense[];
  movements: StockMovement[];
  onBack: () => void;
  onSave: (newSettings: ShopSettings) => void;
  onRestoreBackup: (backup: AppBackupPayload) => void;
  onResetDemoData: () => void;
  lang: 'hi' | 'en';
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  settings,
  products = [],
  bills = [],
  purchases = [],
  expenses = [],
  movements = [],
  onBack,
  onSave,
  onRestoreBackup,
  onResetDemoData,
  lang,
}) => {
  const [formData, setFormData] = useState<ShopSettings>({ ...settings });
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<{
    fileName: string;
    payload: AppBackupPayload;
  } | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFormData({ ...settings });
  }, [settings]);

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = String(ev.target?.result || '');
      if (dataUrl) {
        setFormData((prev) => ({ ...prev, customQrImage: dataUrl }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  // Trigger browser download of JSON backup file
  const handleDownloadBackup = (backupType: 'full' | 'bills_only') => {
    try {
      setBackupError(null);
      const payload = createBackupPayload(
        {
          settings: formData,
          products,
          bills,
          purchases,
          expenses,
          movements,
        },
        backupType
      );

      const jsonString = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);

      const dateStamp = new Date().toISOString().split('T')[0];
      const safeShop = (formData.shopName || 'Dukan-Vyapaar')
        .replace(/[^a-zA-Z0-9-_]/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 28);

      const fileName =
        backupType === 'bills_only'
          ? `${safeShop}-All-Bills-Backup-${dateStamp}.json`
          : `${safeShop}-Full-Backup-${dateStamp}.json`;

      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);

      showToast({
        type: 'success',
        title:
          backupType === 'bills_only'
            ? lang === 'hi'
              ? 'सभी बिलों का बैकअप डाउनलोड हो गया!'
              : 'All Bills Backup Downloaded!'
            : lang === 'hi'
            ? 'पूरा दुकान बैकअप डाउनलोड हो गया!'
            : 'Full Shop Backup Downloaded!',
        message:
          backupType === 'bills_only'
            ? `${bills.length} Sale Bills + ${purchases.length} Purchase Bills (${fileName})`
            : `${products.length} Items, ${bills.length} Sale Bills, ${purchases.length} Purchase Bills, ${expenses.length} Expenses`,
      });
    } catch (err: any) {
      const msg = err?.message || 'Could not generate backup file.';
      setBackupError(msg);
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'बैकअप डाउनलोड फेल हुआ' : 'Backup Download Failed',
        message: msg,
      });
    }
  };

  // Handle JSON Backup File Upload
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupError(null);
    const reader = new FileReader();
    reader.onerror = () => {
      const msg =
        lang === 'hi'
          ? 'फाइल पढ़ने में समस्या आई। कृपया सही JSON फाइल चुनें।'
          : 'Could not read the selected file.';
      setBackupError(msg);
      showToast({
        type: 'error',
        title: lang === 'hi' ? 'फाइल रीड एरर' : 'File Read Error',
        message: msg,
      });
    };

    reader.onload = (event) => {
      try {
        const text = String(event.target?.result || '');
        const validated = parseAndValidateBackupJson(text);
        setPendingBackup({
          fileName: file.name,
          payload: validated,
        });
        showToast({
          type: 'info',
          title:
            lang === 'hi'
              ? 'बैकअप फाइल तैयार है — नीचे पुष्टि करें'
              : 'Backup File Verified — Confirm Restore Below',
          message: file.name,
        });
      } catch (err: any) {
        const msg = err?.message || 'Invalid backup file';
        setBackupError(msg);
        setPendingBackup(null);
        showToast({
          type: 'error',
          title: lang === 'hi' ? 'गलत बैकअप फाइल!' : 'Invalid Backup File',
          message: msg,
        });
      }
    };

    reader.readAsText(file);
  };

  const handleConfirmRestore = () => {
    if (!pendingBackup) return;
    onRestoreBackup(pendingBackup.payload);
    setPendingBackup(null);
  };

  return (
    <div className="space-y-4 pb-24">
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
            {lang === 'hi' ? 'दुकान प्रोफाइल व बैकअप' : 'Shop Profile & Backup'}
          </h2>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
            {lang === 'hi' ? 'फुल-पेज प्रोफाइल सेटिंग्स' : 'Full-Page Profile Settings'}
          </p>
        </div>
      </div>

      {/* Live Profile Hero Card */}
      <div className="bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 rounded-2xl p-4 text-white shadow-md">
        <div className="flex items-start gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/25 flex items-center justify-center shrink-0 shadow-inner">
            <Store className="w-7 h-7 text-emerald-100" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/30 border border-emerald-300/30 text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">
              <Sparkles className="w-3 h-3" />
              {lang === 'hi' ? 'व्यापार प्रोफाइल' : 'Business Profile'}
            </span>
            <h3 className="text-base font-black text-white truncate mt-1">
              {formData.shopName || (lang === 'hi' ? 'आपकी दुकान का नाम' : 'Your Shop Name')}
            </h3>
            <p className="text-xs text-emerald-100 truncate">
              {formData.tagline || (lang === 'hi' ? 'थोक एवं फुटकर विक्रेता' : 'Wholesale & Retail Store')}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] text-emerald-100/90 font-semibold">
              {formData.ownerName && (
                <span className="flex items-center gap-1">
                  <User className="w-3 h-3" /> {formData.ownerName}
                </span>
              )}
              {formData.phone && (
                <span className="flex items-center gap-1">
                  <Phone className="w-3 h-3" /> {formData.phone}
                </span>
              )}
              {formData.gstNumber && (
                <span className="flex items-center gap-1">
                  <FileText className="w-3 h-3" /> GST: {formData.gstNumber}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Shop Profile Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 space-y-3.5 shadow-2xs text-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700/70 pb-2.5">
          <div>
            <h3 className="font-black text-sm text-slate-900 dark:text-white">
              {lang === 'hi' ? 'दुकान व मालिक की जानकारी' : 'Shop & Owner Details'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {lang === 'hi'
                ? 'यह जानकारी आपके सभी बिलों और रसीदों पर छपेगी'
                : 'These details appear on all printed & WhatsApp invoices'}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-slate-700 dark:text-slate-300 font-extrabold block mb-1">
              {lang === 'hi' ? 'दुकान / फर्म का नाम (Shop Name) *' : 'Shop / Firm Name *'}
            </label>
            <div className="relative">
              <Store className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                required
                value={formData.shopName}
                onChange={(e) => setFormData({ ...formData, shopName: e.target.value })}
                placeholder={lang === 'hi' ? 'जैसे: श्री कृष्णा ट्रेडर्स' : 'e.g. Shree Krishna Traders'}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-slate-700 dark:text-slate-300 font-extrabold block mb-1">
                {lang === 'hi' ? 'मालिक का नाम (Owner Name)' : 'Owner Name'}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={formData.ownerName || ''}
                  onChange={(e) => setFormData({ ...formData, ownerName: e.target.value })}
                  placeholder={lang === 'hi' ? 'अपना नाम लिखें' : 'Enter Owner Name'}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="text-slate-700 dark:text-slate-300 font-extrabold block mb-1">
                {lang === 'hi' ? 'मोबाइल नंबर (Phone Number)' : 'Phone Number'}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="9876543210"
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-extrabold block mb-1">
              {lang === 'hi' ? 'टैगलाइन / व्यापार का प्रकार (Tagline)' : 'Tagline / Business Type'}
            </label>
            <input
              type="text"
              value={formData.tagline}
              onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
              placeholder={lang === 'hi' ? 'थोक एवं फुटकर विक्रेता' : 'Wholesale & Retail Groceries'}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="text-slate-700 dark:text-slate-300 font-extrabold block mb-1">
              {lang === 'hi' ? 'दुकान का पता (Shop Address / Mandi)' : 'Shop Address / Mandi Location'}
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <textarea
                rows={2}
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                placeholder={lang === 'hi' ? 'दुकान नंबर, बाज़ार, शहर' : 'Shop No., Main Market, City'}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-slate-700 dark:text-slate-300 font-extrabold block mb-1">
                {lang === 'hi' ? 'GST नंबर (वैकल्पिक)' : 'GSTIN (Optional)'}
              </label>
              <div className="relative">
                <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={formData.gstNumber || ''}
                  onChange={(e) => setFormData({ ...formData, gstNumber: e.target.value })}
                  placeholder="09AAACH7409R1ZZ"
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="text-slate-700 dark:text-slate-300 font-extrabold block mb-1">
                {lang === 'hi' ? 'UPI ID (पेमेंट के लिए)' : 'UPI ID for Payments'}
              </label>
              <div className="relative">
                <CreditCard className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="9044432619@pz"
                  value={formData.upiId || ''}
                  onChange={(e) => setFormData({ ...formData, upiId: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* UPI Payee Name & Custom QR Image Configuration */}
          <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="font-black text-slate-900 dark:text-white">
                  {lang === 'hi'
                    ? 'कस्टम UPI QR कोड (बिलिंग व PDF के लिए)'
                    : 'Custom UPI QR Code (For Billing & PDF)'}
                </span>
              </div>
              <input
                ref={qrInputRef}
                type="file"
                accept="image/*"
                onChange={handleQrImageUpload}
                className="hidden"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => qrInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-700 text-[10px] font-extrabold text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition"
                >
                  {lang === 'hi' ? 'नया QR चुनें' : 'Upload QR'}
                </button>
                {formData.customQrImage !== PROVIDED_UPI_QR_PATH && (
                  <button
                    type="button"
                    onClick={() =>
                      setFormData({
                        ...formData,
                        upiId: '9044432619@pz',
                        upiPayeeName: 'SALMAN (HDFC BANK LTD)',
                        customQrImage: PROVIDED_UPI_QR_PATH,
                      })
                    }
                    className="px-2 py-1 rounded-lg bg-blue-600 text-white text-[10px] font-bold"
                  >
                    {lang === 'hi' ? 'डिफ़ॉल्ट HDFC QR' : 'Default HDFC QR'}
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="text-slate-700 dark:text-slate-300 font-bold text-[11px] block mb-1">
                {lang === 'hi' ? 'UPI खाता नाम / बैंक (Payee Name)' : 'UPI Payee Name / Bank'}
              </label>
              <input
                type="text"
                value={formData.upiPayeeName || 'SALMAN (HDFC BANK LTD)'}
                onChange={(e) => setFormData({ ...formData, upiPayeeName: e.target.value })}
                placeholder="SALMAN (HDFC BANK LTD)"
                className="w-full bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <UpiQrScannerCard settings={formData} lang={lang} compact />
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-black text-xs rounded-xl shadow-sm transition flex items-center justify-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>{lang === 'hi' ? 'प्रोफाइल सेव करें (Save Profile)' : 'Save Shop Profile'}</span>
        </button>
      </form>

      {/* Hidden JSON File Input for Restore */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* DATA BACKUP & RESTORE SECTION */}
      <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-50 via-indigo-50/70 to-emerald-50/50 dark:from-slate-800 dark:via-slate-800/95 dark:to-slate-800 border-2 border-blue-200/80 dark:border-blue-800/60 space-y-3 shadow-2xs text-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileJson className="w-4 h-4" />
            </div>
            <div>
              <h4 className="font-black text-xs text-slate-900 dark:text-white">
                {lang === 'hi'
                  ? 'डेटा बैकअप व रीस्टोर (JSON Backup)'
                  : 'Data Backup & Restore (JSON)'}
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                {lang === 'hi'
                  ? 'फोन बदलने पर स्टॉक, सारे बिल, उधार और खर्च सुरक्षित रखें'
                  : 'Keep all products, bills, udhar & expenses safe when changing phones'}
              </p>
            </div>
          </div>
        </div>

        {/* Current Stored Data Counts */}
        <div className="grid grid-cols-4 gap-2 text-center bg-white/90 dark:bg-slate-900/90 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700">
          <div>
            <span className="text-[9px] font-bold text-slate-400 block uppercase">
              {lang === 'hi' ? 'आइटम' : 'Items'}
            </span>
            <span className="text-xs font-black text-slate-800 dark:text-white">
              {products.length}
            </span>
          </div>
          <div>
            <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 block uppercase">
              {lang === 'hi' ? 'बिक्री बिल' : 'Sale Bills'}
            </span>
            <span className="text-xs font-black text-emerald-700 dark:text-emerald-400">
              {bills.length}
            </span>
          </div>
          <div>
            <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400 block uppercase">
              {lang === 'hi' ? 'खरीद बिल' : 'Pur. Bills'}
            </span>
            <span className="text-xs font-black text-indigo-700 dark:text-indigo-400">
              {purchases.length}
            </span>
          </div>
          <div>
            <span className="text-[9px] font-bold text-rose-600 dark:text-rose-400 block uppercase">
              {lang === 'hi' ? 'खर्च' : 'Expenses'}
            </span>
            <span className="text-xs font-black text-rose-600 dark:text-rose-400">
              {expenses.length}
            </span>
          </div>
        </div>

        {backupError && (
          <div className="p-2.5 bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-700 rounded-xl text-rose-800 dark:text-rose-200 text-[11px] font-bold flex items-start gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{backupError}</span>
          </div>
        )}

        {pendingBackup ? (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/80 border-2 border-emerald-500 rounded-xl space-y-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-black text-emerald-950 dark:text-emerald-100 block truncate">
                  {pendingBackup.fileName}
                </span>
                <span className="text-[10px] text-emerald-800 dark:text-emerald-300 block mt-0.5 font-semibold">
                  {pendingBackup.payload.backupType === 'bills_only'
                    ? lang === 'hi'
                      ? `बिलों का बैकअप: ${pendingBackup.payload.bills?.length || 0} बिक्री बिल, ${pendingBackup.payload.purchases?.length || 0} खरीद बिल`
                      : `Bills Backup: ${pendingBackup.payload.bills?.length || 0} Sale Bills, ${pendingBackup.payload.purchases?.length || 0} Purchase Bills`
                    : lang === 'hi'
                    ? `पूरा बैकअप: ${pendingBackup.payload.products?.length || 0} आइटम, ${pendingBackup.payload.bills?.length || 0} बिक्री बिल, ${pendingBackup.payload.purchases?.length || 0} खरीद बिल, ${pendingBackup.payload.expenses?.length || 0} खर्च`
                    : `Full Backup: ${pendingBackup.payload.products?.length || 0} Items, ${pendingBackup.payload.bills?.length || 0} Sale Bills, ${pendingBackup.payload.purchases?.length || 0} Pur. Bills, ${pendingBackup.payload.expenses?.length || 0} Expenses`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleConfirmRestore}
                className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-black text-[11px] rounded-lg shadow-xs transition flex items-center justify-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {lang === 'hi' ? 'हाँ, डेटा रीस्टोर करें' : 'Yes, Restore Data Now'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPendingBackup(null)}
                className="py-2 px-2.5 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[11px] rounded-lg transition"
              >
                {lang === 'hi' ? 'रद्द' : 'Cancel'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => handleDownloadBackup('full')}
              className="w-full py-2.5 px-3 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-xs rounded-xl shadow-xs transition flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>
                {lang === 'hi'
                  ? 'पूरा डेटा बैकअप डाउनलोड करें (Full JSON)'
                  : 'Download Full Backup (All Data + Bills)'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDownloadBackup('bills_only')}
                className="py-2.5 px-2.5 bg-indigo-50 dark:bg-indigo-950/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 font-extrabold text-[11px] rounded-xl transition active:scale-95 flex items-center justify-center gap-1.5"
              >
                <ReceiptText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="truncate">
                  {lang === 'hi' ? 'सारे बिल बैकअप' : 'Backup All Bills'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="py-2.5 px-2.5 bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800 font-extrabold text-[11px] rounded-xl transition active:scale-95 flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">
                  {lang === 'hi' ? 'बैकअप अपलोड करें' : 'Restore / Import'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Demo Data Reset Card */}
      <div className="bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4">
        {showResetConfirm ? (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 rounded-xl flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-rose-800 dark:text-rose-200">
              {lang === 'hi' ? 'डेमो डेटा रीसेट करें?' : 'Reset to demo data?'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onResetDemoData();
                  setShowResetConfirm(false);
                }}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-black text-xs rounded-lg"
              >
                {lang === 'hi' ? 'हाँ, रीसेट' : 'Yes, Reset'}
              </button>
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="px-2.5 py-1.5 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-lg"
              >
                {lang === 'hi' ? 'रद्द' : 'Cancel'}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowResetConfirm(true)}
            className="w-full py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 text-slate-600 dark:text-slate-400 font-bold text-xs rounded-xl transition flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>
              {lang === 'hi'
                ? 'डेमो स्टोर प्रोडक्ट्स व स्टॉक रीसेट करें'
                : 'Reset Demo Store Products & Stock'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
