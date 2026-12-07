import React, { useMemo } from 'react';
import { Bill, ShopSettings } from '../../types';
import { getStoredCustomers } from '../../utils/storage';
import {
  Store,
  Users,
  Languages,
  Download,
  ChevronRight,
  Sun,
  Moon,
  Phone,
  MapPin,
  ArrowLeft,
  ShieldCheck,
  Sparkles,
  History,
} from 'lucide-react';

interface MenuScreenProps {
  settings: ShopSettings;
  bills: Bill[];
  lang: 'hi' | 'en';
  onSetLang: (lang: 'hi' | 'en') => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenProfile: () => void;
  onOpenLedger: () => void;
  onOpenHistory: () => void;
  onOpenApkDownload: () => void;
  onCloseMenu: () => void;
}

export const MenuScreen: React.FC<MenuScreenProps> = ({
  settings,
  bills,
  lang,
  onSetLang,
  isDarkMode,
  onToggleDarkMode,
  onOpenProfile,
  onOpenLedger,
  onOpenHistory,
  onOpenApkDownload,
  onCloseMenu,
}) => {
  // Quick customer & udhar stats for the Ledger menu card
  const ledgerStats = useMemo(() => {
    const stored = getStoredCustomers();
    const names = new Set<string>();
    stored.forEach((c) => {
      const k = (c.name || '').trim().toLowerCase().replace(/\s+/g, '');
      if (k && k !== 'cashcustomer' && k !== 'cash') names.add(k);
    });

    let totalPending = 0;
    bills.forEach((b) => {
      const k = (b.customerName || '').trim().toLowerCase().replace(/\s+/g, '');
      if (k && k !== 'cashcustomer' && k !== 'cash') names.add(k);
      if (b.paymentMethod === 'udhar' && !b.isUdharPaid) {
        totalPending += Math.max(0, b.totalAmount - (b.paidAmount || 0));
      }
    });

    return {
      customerCount: names.size,
      totalPending,
    };
  }, [bills]);

  return (
    <div className="space-y-4 pb-24 text-xs">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3 shadow-2xs">
        <button
          type="button"
          onClick={onCloseMenu}
          className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 bg-slate-100 dark:bg-slate-700/70 px-3 py-2 rounded-xl active:scale-95 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{lang === 'hi' ? 'होम पर वापस' : 'Back'}</span>
        </button>
        <div className="text-right">
          <h2 className="text-sm font-black text-slate-900 dark:text-white leading-tight">
            {lang === 'hi' ? 'मुख्य मेन्यू (Main Menu)' : 'Main Menu'}
          </h2>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
            {lang === 'hi' ? 'प्रोफाइल, ग्राहक लेजर, हिस्ट्री व ऐप विकल्प' : 'Profile, Customer Ledger, History & App Options'}
          </p>
        </div>
      </div>

      {/* 1. Shop Profile Full-Page Option Card */}
      <div
        onClick={onOpenProfile}
        role="button"
        tabIndex={0}
        className="bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 text-white rounded-2xl p-4 shadow-md cursor-pointer active:scale-[0.99] transition group"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-13 h-13 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/25 flex items-center justify-center shrink-0 shadow-inner">
              <Store className="w-7 h-7 text-emerald-100" />
            </div>
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/15 text-[10px] font-extrabold uppercase tracking-wider text-emerald-100">
                <Sparkles className="w-3 h-3" />
                {lang === 'hi' ? 'दुकान प्रोफाइल (Profile)' : 'Shop Profile'}
              </span>
              <h3 className="text-base font-black text-white truncate mt-1">
                {settings.shopName || 'Vyapar Box'}
              </h3>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-emerald-100/90 font-semibold mt-0.5">
                {settings.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3" /> {settings.phone}
                  </span>
                )}
                {settings.address && (
                  <span className="flex items-center gap-1 truncate max-w-[180px]">
                    <MapPin className="w-3 h-3 shrink-0" /> {settings.address}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="w-9 h-9 rounded-xl bg-white/15 group-hover:bg-white/25 flex items-center justify-center shrink-0 transition">
            <ChevronRight className="w-5 h-5 text-white" />
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-white/15 flex items-center justify-between text-[11px] text-emerald-100 font-bold">
          <span>
            {lang === 'hi'
              ? 'दुकान का नाम, पता, GST और डेटा बैकअप खोलें'
              : 'Open Shop Details, GST, UPI & JSON Data Backup'}
          </span>
          <span className="underline">{lang === 'hi' ? 'खोलें →' : 'Open →'}</span>
        </div>
      </div>

      {/* 2. Customer Ledger Full-Page Option Card */}
      <div
        onClick={onOpenLedger}
        role="button"
        tabIndex={0}
        className="bg-white dark:bg-slate-800/95 hover:bg-indigo-50/40 dark:hover:bg-slate-800 border-2 border-indigo-200/80 dark:border-indigo-800/70 rounded-2xl p-4 shadow-2xs cursor-pointer active:scale-[0.99] transition group"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-700 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Users className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {lang === 'hi' ? 'ग्राहक खाता लेजर (Customer Ledger)' : 'Customer Ledger & Profiles'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                  {ledgerStats.customerCount} {lang === 'hi' ? 'ग्राहक' : 'Customers'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                {lang === 'hi'
                  ? 'ग्राहकों की प्रोफाइल, पता, कुल व्यापार, चुकता और बाकी बिल देखें'
                  : 'View customer profiles, address, total business, paid & unpaid bills'}
              </p>
              {ledgerStats.totalPending > 0 && (
                <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 text-[11px] font-black text-rose-600 dark:text-rose-400">
                  {lang === 'hi' ? 'कुल बाकी उधार:' : 'Total Pending Udhar:'} ₹
                  {ledgerStats.totalPending.toLocaleString('en-IN')}
                </span>
              )}
            </div>
          </div>

          <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 group-hover:translate-x-0.5 flex items-center justify-center shrink-0 transition">
            <ChevronRight className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 2B. Activity History Full-Page Option Card (Date-wise track of all Billing, Edits, Payment Collections & Stock actions) */}
      <div
        onClick={onOpenHistory}
        role="button"
        tabIndex={0}
        className="bg-white dark:bg-slate-800/95 hover:bg-teal-50/40 dark:hover:bg-slate-800 border-2 border-teal-200/80 dark:border-teal-800/70 rounded-2xl p-4 shadow-2xs cursor-pointer active:scale-[0.99] transition group"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-700 text-white flex items-center justify-center shrink-0 shadow-sm">
              <History className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {lang === 'hi' ? 'पूरी हिस्ट्री (Activity History)' : 'History (All Actions)'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300">
                  {lang === 'hi' ? 'तारीख अनुसार' : 'Date-wise'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                {lang === 'hi'
                  ? 'बिलिंग, बिल एडिट, उधार पेमेंट कलेक्शन, स्टॉक और हर एक्शन का पूरा रिकॉर्ड'
                  : 'Complete date-wise log of billing, edits, payment collections & stock actions'}
              </p>
            </div>
          </div>

          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/80 text-teal-600 dark:text-teal-400 group-hover:translate-x-0.5 flex items-center justify-center shrink-0 transition">
            <ChevronRight className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 3. Language Toggle (Hindi / English) inside Menu */}
      <div className="bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Languages className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                {lang === 'hi' ? 'ऐप की भाषा (Language)' : 'App Language (भाषा)'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                {lang === 'hi'
                  ? 'हिन्दी या English में से अपनी पसंद चुनें'
                  : 'Switch app interface between Hindi & English'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 bg-slate-100 dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200/70 dark:border-slate-700">
          <button
            type="button"
            onClick={() => onSetLang('hi')}
            className={`py-2.5 px-3 rounded-lg font-black text-xs transition flex items-center justify-center gap-1.5 ${
              lang === 'hi'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>🇮🇳 हिन्दी (Hindi)</span>
          </button>

          <button
            type="button"
            onClick={() => onSetLang('en')}
            className={`py-2.5 px-3 rounded-lg font-black text-xs transition flex items-center justify-center gap-1.5 ${
              lang === 'en'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>🇬🇧 English</span>
          </button>
        </div>
      </div>

      {/* 4. APK / Mobile App Download Full-Page Option Card */}
      <div
        onClick={onOpenApkDownload}
        role="button"
        tabIndex={0}
        className="bg-white dark:bg-slate-800/90 hover:bg-emerald-50/40 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 shadow-2xs cursor-pointer active:scale-[0.99] transition group"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {lang === 'hi' ? 'मोबाइल APK ऐप डाउनलोड करें' : 'Download Mobile APK / App'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center gap-0.5">
                  <ShieldCheck className="w-3 h-3" /> APK
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                {lang === 'hi'
                  ? 'अपने फोन में ऑफलाइन APK ऐप इनस्टॉल करें या लिंक शेयर करें'
                  : 'Install offline mobile app on your phone or share QR link'}
              </p>
            </div>
          </div>

          <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 group-hover:translate-x-0.5 flex items-center justify-center shrink-0 transition">
            <ChevronRight className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 5. Appearance / Dark Mode Toggle Card */}
      <div className="bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 shadow-2xs flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-amber-400 flex items-center justify-center shrink-0">
            {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {lang === 'hi' ? 'डार्क / लाइट थीम' : 'Dark / Light Theme'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
              {isDarkMode
                ? lang === 'hi'
                  ? 'डार्क मोड चालू है'
                  : 'Dark theme is active'
                : lang === 'hi'
                ? 'लाइट मोड चालू है'
                : 'Light theme is active'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleDarkMode}
          className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none ${
            isDarkMode ? 'bg-emerald-600' : 'bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
              isDarkMode ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
    </div>
  );
};
