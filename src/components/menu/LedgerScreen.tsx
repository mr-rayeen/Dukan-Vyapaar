import React, { useState, useMemo } from 'react';
import { Bill, CustomerRecord, PaymentRecord, ShopSettings } from '../../types';
import { getStoredCustomers, upsertCustomerInStorage } from '../../utils/storage';
import {
  getLocalDateKey,
  formatDateGroupHeader,
  getTodayDateInput,
  isNotTodayDateInput,
  formatShortDisplayDate,
  dateInputToIso,
} from '../../utils/dateUtils';
import { showToast } from '../common/ToastProvider';
import { useBackHandler } from '../../utils/hapticAndBack';
import {
  ArrowLeft,
  Users,
  Search,
  UserPlus,
  Phone,
  MapPin,
  FileText,
  Edit3,
  Check,
  X,
  IndianRupee,
  Receipt,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  MessageCircle,
  Eye,
  Wallet,
  Banknote,
  Smartphone,
  Clock,
  Calendar,
} from 'lucide-react';

interface LedgerScreenProps {
  bills: Bill[];
  settings: ShopSettings;
  onBack: () => void;
  onSettleUdhar: (billId: string) => void;
  onRecordPartPayment: (payment: {
    billId?: string;
    customerName: string;
    customerPhone?: string;
    amount: number;
    paymentMethod: 'cash' | 'upi';
    notes?: string;
    settleWithWaiver?: boolean;
    waiverDiscount?: number;
    paymentDate?: string;
  }) => void;
  onViewBill: (bill: Bill) => void;
  onEditBill?: (bill: Bill) => void;
  onUpdateCustomerInBills?: (
    oldNormName: string,
    newName: string,
    newPhone?: string
  ) => void;
  lang: 'hi' | 'en';
}

interface AggregatedCustomer {
  normKey: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
  lastActivityAt: string;
  allBills: Bill[];
  paidBills: Bill[];
  unpaidBills: Bill[];
  payments: Array<PaymentRecord & { billNumber?: string; isDirectSale?: boolean }>;
  totalBusiness: number;
  totalPaid: number;
  totalPending: number;
}

export const LedgerScreen: React.FC<LedgerScreenProps> = ({
  bills,
  settings,
  onBack,
  onSettleUdhar,
  onRecordPartPayment,
  onViewBill,
  onEditBill,
  onUpdateCustomerInBills,
  lang,
}) => {
  const [customersVersion, setCustomersVersion] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryFilter, setDirectoryFilter] = useState<'all' | 'pending' | 'settled'>('all');
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string | null>(null);

  // Add New Customer inline form state
  const [showAddCustomerForm, setShowAddCustomerForm] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustNotes, setNewCustNotes] = useState('');

  // Customer Profile View States
  const [profileBillTab, setProfileBillTab] = useState<'unpaid' | 'paid' | 'all' | 'payments'>('unpaid');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Inline Collect Payment form inside Customer Profile
  const [showCollectPanel, setShowCollectPanel] = useState(false);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState<'cash' | 'upi'>('cash');
  const [collectBillId, setCollectBillId] = useState<string>('');
  const [collectNotes, setCollectNotes] = useState('');
  const [collectSettleWithWaiver, setCollectSettleWithWaiver] = useState(false);
  const [collectDateKey, setCollectDateKey] = useState<string>(() => getTodayDateInput());

  // Date-wise Collapse state inside Customer Profile
  const [collapsedDates, setCollapsedDates] = useState<Record<string, boolean>>({});

  // Step-by-step mobile Back navigation inside LedgerScreen
  useBackHandler(
    Boolean(selectedCustomerKey && showCollectPanel),
    () => setShowCollectPanel(false),
    70
  );
  useBackHandler(
    Boolean(selectedCustomerKey && isEditingProfile),
    () => setIsEditingProfile(false),
    70
  );
  useBackHandler(
    Boolean(selectedCustomerKey),
    () => setSelectedCustomerKey(null),
    55
  );
  useBackHandler(
    showAddCustomerForm,
    () => setShowAddCustomerForm(false),
    55
  );

  // Build unified customer list from stored CustomerRecords + all bills
  const aggregatedCustomers = useMemo<AggregatedCustomer[]>(() => {
    const storedRecords: CustomerRecord[] = getStoredCustomers();
    const map = new Map<string, AggregatedCustomer>();

    const normalizeKey = (raw: string) =>
      (raw || '').trim().toLowerCase().replace(/\s+/g, '');

    // 1. Seed from stored customer directory
    storedRecords.forEach((rec) => {
      const key = normalizeKey(rec.name);
      if (!key || key === 'cashcustomer' || key === 'cash') return;
      map.set(key, {
        normKey: key,
        name: rec.name.trim(),
        phone: rec.phone || '',
        address: rec.address || '',
        notes: rec.notes || '',
        createdAt: rec.createdAt,
        lastActivityAt: rec.updatedAt || rec.createdAt,
        allBills: [],
        paidBills: [],
        unpaidBills: [],
        payments: [],
        totalBusiness: 0,
        totalPaid: 0,
        totalPending: 0,
      });
    });

    // 2. Merge all bills into customer records
    bills.forEach((bill) => {
      const rawName = (bill.customerName || '').trim();
      const key = normalizeKey(rawName);
      if (!key || key === 'cashcustomer' || key === 'cash') return;

      let entry = map.get(key);
      if (!entry) {
        entry = {
          normKey: key,
          name: rawName,
          phone: bill.customerPhone || '',
          address: '',
          notes: '',
          createdAt: bill.createdAt,
          lastActivityAt: bill.updatedAt || bill.createdAt,
          allBills: [],
          paidBills: [],
          unpaidBills: [],
          payments: [],
          totalBusiness: 0,
          totalPaid: 0,
          totalPending: 0,
        };
        map.set(key, entry);
      } else {
        if (!entry.phone && bill.customerPhone) {
          entry.phone = bill.customerPhone;
        }
        if (new Date(bill.createdAt).getTime() < new Date(entry.createdAt).getTime()) {
          entry.createdAt = bill.createdAt;
        }
        const actDate = bill.updatedAt || bill.createdAt;
        if (new Date(actDate).getTime() > new Date(entry.lastActivityAt).getTime()) {
          entry.lastActivityAt = actDate;
        }
      }

      entry.allBills.push(bill);
      entry.totalBusiness += bill.totalAmount;

      if (bill.paymentMethod === 'cash' || bill.paymentMethod === 'upi') {
        entry.paidBills.push(bill);
        entry.totalPaid += bill.totalAmount;
        entry.payments.push({
          id: `direct-${bill.id}`,
          billId: bill.id,
          billNumber: bill.billNumber,
          customerName: entry.name,
          customerPhone: entry.phone,
          amount: bill.totalAmount,
          paymentMethod: bill.paymentMethod,
          notes: lang === 'hi' ? 'तुरंत बिल पेमेंट' : 'Direct Bill Payment',
          date: bill.createdAt,
          createdAt: bill.createdAt,
          isDirectSale: true,
        });
      } else {
        // Udhar bill
        const billPaid = bill.isUdharPaid
          ? bill.totalAmount
          : Math.min(bill.totalAmount, bill.paidAmount || 0);
        const billPending = bill.isUdharPaid
          ? 0
          : Math.max(0, bill.totalAmount - (bill.paidAmount || 0));

        entry.totalPaid += billPaid;
        entry.totalPending += billPending;

        if (bill.isUdharPaid || billPending === 0) {
          entry.paidBills.push(bill);
        } else {
          entry.unpaidBills.push(bill);
        }

        if (Array.isArray(bill.payments) && bill.payments.length > 0) {
          bill.payments.forEach((p) => {
            entry!.payments.push({
              ...p,
              billNumber: p.billNumber || bill.billNumber,
              isDirectSale: false,
            });
          });
        } else if (billPaid > 0) {
          entry.payments.push({
            id: `settled-${bill.id}`,
            billId: bill.id,
            billNumber: bill.billNumber,
            customerName: entry.name,
            customerPhone: entry.phone,
            amount: billPaid,
            paymentMethod: 'cash',
            notes: lang === 'hi' ? 'उधार जमा' : 'Udhar Collected',
            date: bill.updatedAt || bill.createdAt,
            createdAt: bill.updatedAt || bill.createdAt,
            isDirectSale: false,
          });
        }
      }
    });

    // Sort bills & payments newest first per customer
    const list = Array.from(map.values()).map((c) => ({
      ...c,
      allBills: [...c.allBills].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      paidBills: [...c.paidBills].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      unpaidBills: [...c.unpaidBills].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      payments: [...c.payments].sort(
        (a, b) => new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime()
      ),
    }));

    // Sort customers: highest pending first, then recent activity
    return list.sort((a, b) => {
      if (b.totalPending !== a.totalPending) return b.totalPending - a.totalPending;
      return new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime();
    });
  }, [bills, customersVersion, lang]);

  // Global summary KPIs across all customers
  const globalSummary = useMemo(() => {
    return aggregatedCustomers.reduce(
      (acc, c) => {
        acc.totalCustomers += 1;
        acc.totalBusiness += c.totalBusiness;
        acc.totalPaid += c.totalPaid;
        acc.totalPending += c.totalPending;
        if (c.totalPending > 0) acc.pendingCustomersCount += 1;
        return acc;
      },
      {
        totalCustomers: 0,
        totalBusiness: 0,
        totalPaid: 0,
        totalPending: 0,
        pendingCustomersCount: 0,
      }
    );
  }, [aggregatedCustomers]);

  // Filtered customers for directory view (space-insensitive search)
  const filteredCustomers = useMemo(() => {
    const qNorm = searchQuery.trim().toLowerCase().replace(/\s+/g, '');
    return aggregatedCustomers.filter((c) => {
      if (directoryFilter === 'pending' && c.totalPending <= 0) return false;
      if (directoryFilter === 'settled' && c.totalPending > 0) return false;
      if (!qNorm) return true;
      const hay = `${c.name}${c.phone}${c.address}${c.notes}`
        .toLowerCase()
        .replace(/\s+/g, '');
      return hay.includes(qNorm);
    });
  }, [aggregatedCustomers, searchQuery, directoryFilter]);

  const selectedCustomer = useMemo(
    () => aggregatedCustomers.find((c) => c.normKey === selectedCustomerKey) || null,
    [aggregatedCustomers, selectedCustomerKey]
  );

  // Open customer profile full-page view
  const handleSelectCustomer = (cust: AggregatedCustomer) => {
    setSelectedCustomerKey(cust.normKey);
    setProfileBillTab(cust.unpaidBills.length > 0 ? 'unpaid' : 'paid');
    setIsEditingProfile(false);
    setShowCollectPanel(false);
    setCollapsedDates({});
    setEditName(cust.name);
    setEditPhone(cust.phone);
    setEditAddress(cust.address);
    setEditNotes(cust.notes);
  };

  // Add a new customer in Ledger
  const handleAddNewCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newCustName.trim();
    if (!cleanName) return;

    upsertCustomerInStorage(cleanName, newCustPhone, newCustAddress, newCustNotes);
    setCustomersVersion((v) => v + 1);
    setNewCustName('');
    setNewCustPhone('');
    setNewCustAddress('');
    setNewCustNotes('');
    setShowAddCustomerForm(false);

    showToast({
      type: 'success',
      title: lang === 'hi' ? 'नया ग्राहक प्रोफाइल जुड़ गया!' : 'Customer Profile Added!',
      message: cleanName,
    });
  };

  // Save edited customer profile details
  const handleSaveCustomerProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const cleanName = editName.trim();
    if (!cleanName) return;

    upsertCustomerInStorage(
      cleanName,
      editPhone,
      editAddress,
      editNotes,
      selectedCustomer.name
    );

    if (onUpdateCustomerInBills) {
      onUpdateCustomerInBills(selectedCustomer.normKey, cleanName, editPhone.trim());
    }

    const newNormKey = cleanName.toLowerCase().replace(/\s+/g, '');
    setCustomersVersion((v) => v + 1);
    setSelectedCustomerKey(newNormKey);
    setIsEditingProfile(false);

    showToast({
      type: 'success',
      title: lang === 'hi' ? 'ग्राहक प्रोफाइल अपडेट हो गई!' : 'Customer Profile Updated!',
      message: `${cleanName}${editAddress ? ` • ${editAddress}` : ''}`,
    });
  };

  // Record payment directly from Customer Profile full page
  const handleCollectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const amt = Number(collectAmount);
    if (!amt || amt <= 0) return;

    const targetBill = collectBillId
      ? selectedCustomer.unpaidBills.find((ub) => ub.id === collectBillId)
      : null;
    const targetMaxDue = targetBill
      ? Math.max(0, targetBill.totalAmount - (targetBill.paidAmount || 0))
      : selectedCustomer.totalPending;
    const shortfall =
      targetMaxDue > amt ? Number((targetMaxDue - amt).toFixed(2)) : 0;

    onRecordPartPayment({
      billId: collectBillId || undefined,
      customerName: selectedCustomer.name,
      customerPhone: selectedCustomer.phone || undefined,
      amount: amt,
      paymentMethod: collectMethod,
      notes: collectNotes.trim() || undefined,
      settleWithWaiver: collectSettleWithWaiver && shortfall > 0,
      waiverDiscount: collectSettleWithWaiver && shortfall > 0 ? shortfall : 0,
      paymentDate: dateInputToIso(collectDateKey),
    });

    setCollectAmount('');
    setCollectNotes('');
    setCollectBillId('');
    setCollectSettleWithWaiver(false);
    setCollectDateKey(getTodayDateInput());
    setShowCollectPanel(false);
  };

  // Group current customer's bills by date
  const activeBillsList = useMemo(() => {
    if (!selectedCustomer) return [];
    if (profileBillTab === 'unpaid') return selectedCustomer.unpaidBills;
    if (profileBillTab === 'paid') return selectedCustomer.paidBills;
    if (profileBillTab === 'all') return selectedCustomer.allBills;
    return [];
  }, [selectedCustomer, profileBillTab]);

  const groupedBillsByDate = useMemo(() => {
    const groups = new Map<
      string,
      {
        dateKey: string;
        label: string;
        bills: Bill[];
        totalAmount: number;
        totalPending: number;
      }
    >();

    activeBillsList.forEach((bill) => {
      const dateKey = getLocalDateKey(bill.createdAt);
      const existing = groups.get(dateKey);
      const pending =
        bill.paymentMethod === 'udhar' && !bill.isUdharPaid
          ? Math.max(0, bill.totalAmount - (bill.paidAmount || 0))
          : 0;
      if (existing) {
        existing.bills.push(bill);
        existing.totalAmount += bill.totalAmount;
        existing.totalPending += pending;
      } else {
        groups.set(dateKey, {
          dateKey,
          label: formatDateGroupHeader(dateKey, lang),
          bills: [bill],
          totalAmount: bill.totalAmount,
          totalPending: pending,
        });
      }
    });

    return Array.from(groups.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [activeBillsList, lang]);

  const groupedPaymentsByDate = useMemo(() => {
    if (!selectedCustomer) return [];
    const groups = new Map<
      string,
      {
        dateKey: string;
        label: string;
        payments: Array<PaymentRecord & { billNumber?: string; isDirectSale?: boolean }>;
        totalAmount: number;
      }
    >();

    selectedCustomer.payments.forEach((pay) => {
      const dateKey = getLocalDateKey(pay.date || pay.createdAt);
      const existing = groups.get(dateKey);
      if (existing) {
        existing.payments.push(pay);
        existing.totalAmount += pay.amount;
      } else {
        groups.set(dateKey, {
          dateKey,
          label: formatDateGroupHeader(dateKey, lang),
          payments: [pay],
          totalAmount: pay.amount,
        });
      }
    });

    return Array.from(groups.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [selectedCustomer, lang]);

  const toggleDateCollapse = (key: string) => {
    setCollapsedDates((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllDatesCollapsed = (keys: string[], collapsed: boolean) => {
    const next: Record<string, boolean> = {};
    keys.forEach((k) => {
      next[k] = collapsed;
    });
    setCollapsedDates((prev) => ({ ...prev, ...next }));
  };

  // Send WhatsApp Ledger Statement to Customer
  const handleSendWhatsAppStatement = (cust: AggregatedCustomer) => {
    const msg =
      lang === 'hi'
        ? `नमस्कार *${cust.name}* जी,\n*${settings.shopName}* में आपके खाते का विवरण:\n\n• कुल खरीदारी (Total Business): ₹${cust.totalBusiness.toLocaleString('en-IN')}\n• कुल जमा (Total Paid): ₹${cust.totalPaid.toLocaleString('en-IN')}\n• *बाकी उधार (Pending Balance): ₹${cust.totalPending.toLocaleString('en-IN')}*\n• कुल बिल: ${cust.allBills.length} (${cust.unpaidBills.length} बाकी)\n\nधन्यवाद!\n${settings.shopName} (${settings.phone || ''})`
        : `Hello *${cust.name}*,\nAccount Statement from *${settings.shopName}*:\n\n• Total Business: ₹${cust.totalBusiness.toLocaleString('en-IN')}\n• Total Paid: ₹${cust.totalPaid.toLocaleString('en-IN')}\n• *Pending Due: ₹${cust.totalPending.toLocaleString('en-IN')}*\n• Total Bills: ${cust.allBills.length} (${cust.unpaidBills.length} unpaid)\n\nThank you!\n${settings.shopName}`;

    const cleanPhone = (cust.phone || '').replace(/\D/g, '');
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const url = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  // ============================================================================
  // VIEW B: FULL-PAGE CUSTOMER PROFILE & KHATA VIEW (NO POPUP!)
  // ============================================================================
  if (selectedCustomer) {
    const currentGroupKeys =
      profileBillTab === 'payments'
        ? groupedPaymentsByDate.map((g) => `pay-${g.dateKey}`)
        : groupedBillsByDate.map((g) => `bill-${profileBillTab}-${g.dateKey}`);

    return (
      <div className="space-y-4 pb-24 text-xs">
        {/* Top Full-Page Back Navigation */}
        <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3 shadow-2xs">
          <button
            type="button"
            onClick={() => {
              setSelectedCustomerKey(null);
              setIsEditingProfile(false);
              setShowCollectPanel(false);
            }}
            className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 bg-slate-100 dark:bg-slate-700/70 px-3 py-2 rounded-xl active:scale-95 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{lang === 'hi' ? 'सभी ग्राहक (लेजर)' : 'All Customers'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditName(selectedCustomer.name);
              setEditPhone(selectedCustomer.phone);
              setEditAddress(selectedCustomer.address);
              setEditNotes(selectedCustomer.notes);
              setIsEditingProfile(!isEditingProfile);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-extrabold text-xs transition active:scale-95 ${
              isEditingProfile
                ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>
              {isEditingProfile
                ? lang === 'hi'
                  ? 'बंद करें'
                  : 'Close Edit'
                : lang === 'hi'
                ? 'प्रोफाइल एडिट करें'
                : 'Edit Profile'}
            </span>
          </button>
        </div>

        {/* Customer Profile Hero Card */}
        <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white rounded-2xl p-4 shadow-md space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-black text-lg flex items-center justify-center shrink-0 shadow-md border border-white/20">
                {selectedCustomer.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-black text-white truncate">
                  {selectedCustomer.name}
                </h2>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-slate-300 font-semibold">
                  <span className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    {selectedCustomer.phone ||
                      (lang === 'hi' ? 'मोबाइल नंबर नहीं जुड़ा' : 'No phone added')}
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    {selectedCustomer.address ||
                      (lang === 'hi' ? 'पता जोड़ने के लिए एडिट करें' : 'Tap Edit to add address')}
                  </span>
                </div>
                {selectedCustomer.notes && (
                  <p className="text-[11px] text-emerald-200/90 mt-1.5 bg-white/10 px-2.5 py-1 rounded-lg border border-white/10">
                    <FileText className="w-3 h-3 inline mr-1" />
                    {selectedCustomer.notes}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 3 Business Summary KPI Cards inside Customer Profile */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="bg-white/10 backdrop-blur-xs border border-white/15 rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-300 block">
                {lang === 'hi' ? 'कुल व्यापार' : 'Total Business'}
              </span>
              <span className="text-sm font-black text-white block mt-0.5">
                ₹{selectedCustomer.totalBusiness.toLocaleString('en-IN')}
              </span>
              <span className="text-[9px] text-slate-300 font-semibold">
                {selectedCustomer.allBills.length} {lang === 'hi' ? 'बिल' : 'Bills'}
              </span>
            </div>

            <div className="bg-emerald-500/20 backdrop-blur-xs border border-emerald-400/30 rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-emerald-200 block">
                {lang === 'hi' ? 'कुल जमा (Paid)' : 'Total Paid'}
              </span>
              <span className="text-sm font-black text-emerald-300 block mt-0.5">
                ₹{selectedCustomer.totalPaid.toLocaleString('en-IN')}
              </span>
              <span className="text-[9px] text-emerald-200/90 font-semibold">
                {selectedCustomer.paidBills.length} {lang === 'hi' ? 'चुकता बिल' : 'Paid Bills'}
              </span>
            </div>

            <div
              className={`backdrop-blur-xs border rounded-xl p-2.5 ${
                selectedCustomer.totalPending > 0
                  ? 'bg-rose-500/25 border-rose-400/40'
                  : 'bg-white/10 border-white/15'
              }`}
            >
              <span className="text-[10px] font-bold text-rose-200 block">
                {lang === 'hi' ? 'बाकी उधार' : 'Pending Due'}
              </span>
              <span
                className={`text-sm font-black block mt-0.5 ${
                  selectedCustomer.totalPending > 0 ? 'text-rose-300' : 'text-emerald-300'
                }`}
              >
                ₹{selectedCustomer.totalPending.toLocaleString('en-IN')}
              </span>
              <span className="text-[9px] text-rose-200/90 font-semibold">
                {selectedCustomer.unpaidBills.length} {lang === 'hi' ? 'बाकी बिल' : 'Unpaid Bills'}
              </span>
            </div>
          </div>

          {/* Quick Action Buttons in Customer Profile */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {selectedCustomer.totalPending > 0 && (
              <button
                type="button"
                onClick={() => setShowCollectPanel(!showCollectPanel)}
                className="flex-1 py-2.5 px-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-xl shadow-xs flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <Wallet className="w-4 h-4" />
                <span>
                  {lang === 'hi' ? 'उधार जमा करें (Collect)' : 'Collect Payment'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSendWhatsAppStatement(selectedCustomer)}
              className="py-2.5 px-3 bg-white/15 hover:bg-white/25 text-white font-extrabold text-xs rounded-xl flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <MessageCircle className="w-4 h-4 text-emerald-400" />
              <span>{lang === 'hi' ? 'WhatsApp हिसाब' : 'WhatsApp'}</span>
            </button>

            {selectedCustomer.phone && (
              <a
                href={`tel:${selectedCustomer.phone}`}
                className="py-2.5 px-3 bg-white/15 hover:bg-white/25 text-white font-extrabold text-xs rounded-xl flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <Phone className="w-4 h-4 text-sky-400" />
                <span>{lang === 'hi' ? 'कॉल' : 'Call'}</span>
              </a>
            )}
          </div>
        </div>

        {/* Inline Edit Customer Profile Section (Full Page Card, No Popup!) */}
        {isEditingProfile && (
          <form
            onSubmit={handleSaveCustomerProfile}
            className="bg-white dark:bg-slate-800 border-2 border-emerald-500/70 rounded-2xl p-4 space-y-3 shadow-sm"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-2">
              <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                <Edit3 className="w-4 h-4 text-emerald-600" />
                <span>
                  {lang === 'hi'
                    ? 'ग्राहक प्रोफाइल एडिट करें (नाम, नंबर, पता)'
                    : 'Edit Customer Profile (Name, Phone, Address)'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setIsEditingProfile(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                  {lang === 'hi' ? 'ग्राहक / दुकान का नाम *' : 'Customer / Shop Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                  {lang === 'hi' ? 'मोबाइल नंबर (Phone Number)' : 'Phone Number'}
                </label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                {lang === 'hi' ? 'ग्राहक का पता (Address / Market)' : 'Customer Address / Market'}
              </label>
              <input
                type="text"
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'जैसे: मेन बाज़ार, गली नं. 4, कानपुर'
                    : 'e.g. Main Market, Near Bus Stand'
                }
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                {lang === 'hi' ? 'अन्य जानकारी / नोट्स (GST, दुकान विवरण)' : 'Additional Details / Notes'}
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'जैसे: थोक ग्राहक, हर सोमवार पेमेंट'
                    : 'e.g. Wholesale buyer, weekly settlement'
                }
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-xs active:scale-95 transition"
              >
                <Check className="w-4 h-4" />
                <span>{lang === 'hi' ? 'प्रोफाइल सेव करें' : 'Save Customer Details'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsEditingProfile(false)}
                className="py-2.5 px-4 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl"
              >
                {lang === 'hi' ? 'रद्द' : 'Cancel'}
              </button>
            </div>
          </form>
        )}

        {/* Inline Collect Payment Form inside Customer Profile */}
        {showCollectPanel && selectedCustomer.totalPending > 0 && (() => {
          const targetBillForCollect = collectBillId
            ? selectedCustomer.unpaidBills.find((ub) => ub.id === collectBillId)
            : null;
          const targetMaxDue = targetBillForCollect
            ? Math.max(0, targetBillForCollect.totalAmount - (targetBillForCollect.paidAmount || 0))
            : selectedCustomer.totalPending;
          const parsedCollectAmt = Number(collectAmount) || 0;
          const collectShortfall =
            targetMaxDue > 0 && parsedCollectAmt > 0 && parsedCollectAmt < targetMaxDue
              ? Number((targetMaxDue - parsedCollectAmt).toFixed(2))
              : 0;
          const round10Val = targetMaxDue > 10 ? Math.floor(targetMaxDue / 10) * 10 : 0;
          const round10Diff =
            targetMaxDue > 10 && targetMaxDue % 10 !== 0
              ? Number((targetMaxDue - round10Val).toFixed(2))
              : 0;

          return (
            <form
              onSubmit={handleCollectSubmit}
              className="bg-amber-50/90 dark:bg-amber-950/40 border-2 border-amber-400 dark:border-amber-700 rounded-2xl p-4 space-y-3 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <h4 className="font-black text-xs text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                  <IndianRupee className="w-4 h-4 text-amber-600" />
                  <span>
                    {lang === 'hi'
                      ? `${selectedCustomer.name} से उधार पेमेंट जमा करें`
                      : `Record Udhar Payment from ${selectedCustomer.name}`}
                  </span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setShowCollectPanel(false);
                    setCollectSettleWithWaiver(false);
                  }}
                  className="text-amber-700 dark:text-amber-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Payment Date Picker at Top of Payment Collection Panel */}
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10.5px] font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-600" />
                    <span>{lang === 'hi' ? 'पेमेंट तारीख (Payment Date):' : 'Payment Date:'}</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={collectDateKey}
                      onChange={(e) => setCollectDateKey(e.target.value || getTodayDateInput())}
                      className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                    {isNotTodayDateInput(collectDateKey) && (
                      <button
                        type="button"
                        onClick={() => setCollectDateKey(getTodayDateInput())}
                        className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 text-[10px] font-black"
                      >
                        {lang === 'hi' ? 'आज (Today)' : 'Today'}
                      </button>
                    )}
                  </div>
                </div>
                {isNotTodayDateInput(collectDateKey) && (
                  <div className="px-2 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/80 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[10px] font-black flex items-center gap-1.5">
                    <Calendar className="w-3 h-3 text-amber-700 shrink-0" />
                    <span>
                      Payment Date: {formatShortDisplayDate(collectDateKey)} (Not Today)
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] font-extrabold text-amber-900 dark:text-amber-300 block mb-1">
                    {lang === 'hi'
                      ? `जमा राशि (₹) * (बकाया: ₹${targetMaxDue})`
                      : `Amount Received (₹) * (Due: ₹${targetMaxDue})`}
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max={targetMaxDue}
                    value={collectAmount}
                    onChange={(e) => setCollectAmount(e.target.value)}
                    placeholder={`Max ₹${targetMaxDue}`}
                    className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl px-3 py-2 text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  />
                  {round10Diff > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setCollectAmount(String(round10Val));
                        setCollectSettleWithWaiver(true);
                      }}
                      className="mt-1.5 w-full py-1 px-2 rounded-lg bg-teal-100 dark:bg-teal-950/70 border border-teal-300 dark:border-teal-700 text-teal-900 dark:text-teal-200 text-[10px] font-black text-left flex items-center justify-between"
                    >
                      <span>
                        {lang === 'hi'
                          ? `✨ छुट्टा सेटल: ₹${round10Val} लें (-₹${round10Diff} छूट)`
                          : `✨ Chutta Settle: ₹${round10Val} (-₹${round10Diff} Waiver)`}
                      </span>
                      <span className="underline">{lang === 'hi' ? 'चुनें' : 'Apply'}</span>
                    </button>
                  )}
                </div>

                <div>
                  <label className="text-[10px] font-extrabold text-amber-900 dark:text-amber-300 block mb-1">
                    {lang === 'hi' ? 'पेमेंट का तरीका' : 'Payment Mode'}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCollectMethod('cash')}
                      className={`py-2 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 border ${
                        collectMethod === 'cash'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      <span>Cash</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCollectMethod('upi')}
                      className={`py-2 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 border ${
                        collectMethod === 'upi'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>UPI</span>
                    </button>
                  </div>
                </div>
              </div>

              {selectedCustomer.unpaidBills.length > 1 && (
                <div>
                  <label className="text-[10px] font-extrabold text-amber-900 dark:text-amber-300 block mb-1">
                    {lang === 'hi' ? 'किस बिल में जमा करें?' : 'Allocate to Bill'}
                  </label>
                  <select
                    value={collectBillId}
                    onChange={(e) => {
                      setCollectBillId(e.target.value);
                      setCollectSettleWithWaiver(false);
                    }}
                    className="w-full bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    <option value="">
                      {lang === 'hi'
                        ? 'पुराने बिलों से अपने-आप घटाएं (Auto FIFO)'
                        : 'Auto-adjust oldest unpaid bills first (FIFO)'}
                    </option>
                    {selectedCustomer.unpaidBills.map((ub) => {
                      const rem = Math.max(0, ub.totalAmount - (ub.paidAmount || 0));
                      return (
                        <option key={ub.id} value={ub.id}>
                          #{ub.billNumber} — {lang === 'hi' ? 'बाकी' : 'Due'} ₹{rem.toLocaleString('en-IN')}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {/* Smart Chutta / Waiver Toggle when amount < targetMaxDue */}
              {collectShortfall > 0 && (
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700 space-y-1.5">
                  <div className="text-[10px] font-black text-teal-800 dark:text-teal-300">
                    {lang === 'hi'
                      ? `💡 बाकी ₹${collectShortfall} अंतर का क्या करना है?`
                      : `💡 How to handle remaining ₹${collectShortfall}?`}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCollectSettleWithWaiver(true)}
                      className={`p-2 rounded-xl border text-left text-[11px] font-black transition ${
                        collectSettleWithWaiver
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {lang === 'hi'
                        ? `✅ ₹${collectShortfall} छुट्टा/छूट देकर पूरा सेटल (बकाया ₹0)`
                        : `✅ Waive ₹${collectShortfall} & Settle Full (Due ₹0)`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCollectSettleWithWaiver(false)}
                      className={`p-2 rounded-xl border text-left text-[11px] font-black transition ${
                        !collectSettleWithWaiver
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {lang === 'hi'
                        ? `⏳ किश्त जमा करें (₹${collectShortfall} उधार बकाया रखें)`
                        : `⏳ Part Payment (Keep ₹${collectShortfall} Due)`}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={collectNotes}
                  onChange={(e) => setCollectNotes(e.target.value)}
                  placeholder={lang === 'hi' ? 'नोट्स (वैकल्पिक)' : 'Notes (optional)'}
                  className="flex-1 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-xs active:scale-95 transition"
                >
                  {collectShortfall > 0 && collectSettleWithWaiver
                    ? lang === 'hi'
                      ? `₹${parsedCollectAmt} जमा + ₹${collectShortfall} छूट सेटल`
                      : `Save ₹${parsedCollectAmt} + Waive ₹${collectShortfall}`
                    : lang === 'hi'
                    ? 'जमा सेव करें'
                    : 'Save Payment'}
                </button>
              </div>
            </form>
          );
        })()}

        {/* Sub-Tabs: Unpaid Bills (बाकी बिल) | Paid Bills (चुकता बिल) | All Bills | Payments */}
        <div className="grid grid-cols-4 gap-1.5 bg-slate-100 dark:bg-slate-800/90 p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setProfileBillTab('unpaid')}
            className={`py-2 px-1.5 rounded-xl font-extrabold text-[11px] transition flex flex-col items-center justify-center gap-0.5 ${
              profileBillTab === 'unpaid'
                ? 'bg-rose-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
            }`}
          >
            <span>{lang === 'hi' ? 'बाकी बिल' : 'Unpaid'}</span>
            <span className="text-[10px] opacity-90 font-black">
              ({selectedCustomer.unpaidBills.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setProfileBillTab('paid')}
            className={`py-2 px-1.5 rounded-xl font-extrabold text-[11px] transition flex flex-col items-center justify-center gap-0.5 ${
              profileBillTab === 'paid'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
            }`}
          >
            <span>{lang === 'hi' ? 'चुकता बिल' : 'Paid Bills'}</span>
            <span className="text-[10px] opacity-90 font-black">
              ({selectedCustomer.paidBills.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setProfileBillTab('all')}
            className={`py-2 px-1.5 rounded-xl font-extrabold text-[11px] transition flex flex-col items-center justify-center gap-0.5 ${
              profileBillTab === 'all'
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
            }`}
          >
            <span>{lang === 'hi' ? 'सभी बिल' : 'All Bills'}</span>
            <span className="text-[10px] opacity-90 font-black">
              ({selectedCustomer.allBills.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setProfileBillTab('payments')}
            className={`py-2 px-1.5 rounded-xl font-extrabold text-[11px] transition flex flex-col items-center justify-center gap-0.5 ${
              profileBillTab === 'payments'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
            }`}
          >
            <span>{lang === 'hi' ? 'जमा हिस्ट्री' : 'Payments'}</span>
            <span className="text-[10px] opacity-90 font-black">
              ({selectedCustomer.payments.length})
            </span>
          </button>
        </div>

        {/* Expand All / Collapse All Bar for Date Groups */}
        {currentGroupKeys.length > 0 && (
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400">
              {profileBillTab === 'unpaid'
                ? lang === 'hi'
                  ? `तारीख के अनुसार बाकी उधार बिल (${selectedCustomer.unpaidBills.length})`
                  : `Date-wise Unpaid Bills (${selectedCustomer.unpaidBills.length})`
                : profileBillTab === 'paid'
                ? lang === 'hi'
                  ? `तारीख के अनुसार चुकता बिल (${selectedCustomer.paidBills.length})`
                  : `Date-wise Paid Bills (${selectedCustomer.paidBills.length})`
                : profileBillTab === 'all'
                ? lang === 'hi'
                  ? `तारीख के अनुसार सभी बिल (${selectedCustomer.allBills.length})`
                  : `Date-wise All Bills (${selectedCustomer.allBills.length})`
                : lang === 'hi'
                ? `तारीख के अनुसार जमा पेमेंट (${selectedCustomer.payments.length})`
                : `Date-wise Payments (${selectedCustomer.payments.length})`}
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAllDatesCollapsed(currentGroupKeys, false)}
                className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"
              >
                {lang === 'hi' ? 'सब खोलें' : 'Expand All'}
              </button>
              <button
                type="button"
                onClick={() => setAllDatesCollapsed(currentGroupKeys, true)}
                className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-slate-700 text-[10px] font-extrabold text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700"
              >
                {lang === 'hi' ? 'सब समेटें' : 'Collapse All'}
              </button>
            </div>
          </div>
        )}

        {/* Date-Wise Grouped Bills or Payments */}
        {profileBillTab !== 'payments' ? (
          groupedBillsByDate.length === 0 ? (
            <div className="bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-8 text-center space-y-2">
              <Receipt className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                {profileBillTab === 'unpaid'
                  ? lang === 'hi'
                    ? 'इस ग्राहक का कोई बाकी उधार बिल नहीं है!'
                    : 'No unpaid bills for this customer!'
                  : profileBillTab === 'paid'
                  ? lang === 'hi'
                    ? 'कोई चुकता बिल नहीं मिला।'
                    : 'No paid bills found.'
                  : lang === 'hi'
                  ? 'अभी तक कोई बिल नहीं बना है।'
                  : 'No bills created yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedBillsByDate.map((group) => {
                const collapseKey = `bill-${profileBillTab}-${group.dateKey}`;
                const isCollapsed = !!collapsedDates[collapseKey];

                return (
                  <div
                    key={group.dateKey}
                    className="bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/90 rounded-2xl overflow-hidden shadow-2xs"
                  >
                    {/* Collapsible Date Header */}
                    <button
                      type="button"
                      onClick={() => toggleDateCollapse(collapseKey)}
                      className="w-full px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-800/90 hover:bg-slate-100/80 dark:hover:bg-slate-700/60 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-700/70 transition text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span className="font-black text-xs text-slate-800 dark:text-slate-100 truncate">
                          {group.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0">
                          {group.bills.length} {lang === 'hi' ? 'बिल' : 'Bills'}
                        </span>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-black text-xs text-slate-900 dark:text-white block">
                          ₹{group.totalAmount.toLocaleString('en-IN')}
                        </span>
                        {group.totalPending > 0 && (
                          <span className="text-[10px] font-extrabold text-rose-600 dark:text-rose-400 block">
                            {lang === 'hi' ? 'बाकी:' : 'Due:'} ₹
                            {group.totalPending.toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </button>

                    {/* Bills inside Date Group */}
                    {!isCollapsed && (
                      <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
                        {group.bills.map((bill) => {
                          const isUdhar = bill.paymentMethod === 'udhar';
                          const paidAmt =
                            !isUdhar || bill.isUdharPaid
                              ? bill.totalAmount
                              : Math.min(bill.totalAmount, bill.paidAmount || 0);
                          const pendingAmt =
                            isUdhar && !bill.isUdharPaid
                              ? Math.max(0, bill.totalAmount - (bill.paidAmount || 0))
                              : 0;
                          const isFullyPaid = !isUdhar || bill.isUdharPaid || pendingAmt === 0;

                          return (
                            <div
                              key={bill.id}
                              className="p-3.5 hover:bg-slate-50/60 dark:hover:bg-slate-800/50 transition space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-black text-xs text-slate-900 dark:text-white whitespace-nowrap">
                                      #{bill.billNumber}
                                    </span>
                                    {bill.isEdited && (
                                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 text-[9px] font-black uppercase whitespace-nowrap">
                                        Edited
                                      </span>
                                    )}
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase whitespace-nowrap ${
                                        isFullyPaid
                                          ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300'
                                          : 'bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300'
                                      }`}
                                    >
                                      {isFullyPaid
                                        ? lang === 'hi'
                                          ? `चुकता (${bill.paymentMethod.toUpperCase()})`
                                          : `PAID (${bill.paymentMethod.toUpperCase()})`
                                        : lang === 'hi'
                                        ? 'बाकी उधार (UNPAID)'
                                        : 'UNPAID UDHAR'}
                                    </span>
                                  </div>
                                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5 flex items-center flex-wrap gap-x-1 gap-y-0.5">
                                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                      <Clock className="w-3 h-3 shrink-0" />
                                      {new Date(bill.createdAt).toLocaleTimeString('en-IN', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                    <span>•</span>
                                    <span className="whitespace-nowrap">
                                      {bill.isOldPadBill
                                        ? lang === 'hi'
                                          ? 'पुराना पैड उधार बिल'
                                          : 'Old Pad Udhar Bill'
                                        : `${bill.items.length} ${lang === 'hi' ? 'आइटम' : 'Items'}`}
                                    </span>
                                  </p>
                                </div>

                                <div className="text-right shrink-0">
                                  <span className="text-sm font-black text-slate-900 dark:text-white block whitespace-nowrap">
                                    ₹{bill.totalAmount.toLocaleString('en-IN')}
                                  </span>
                                  {!isFullyPaid && (
                                    <span className="text-[10px] font-extrabold text-rose-600 dark:text-rose-400 block whitespace-nowrap">
                                      {lang === 'hi' ? 'बाकी:' : 'Due:'} ₹
                                      {pendingAmt.toLocaleString('en-IN')}
                                    </span>
                                  )}
                                  {isUdhar && paidAmt > 0 && !isFullyPaid && (
                                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block whitespace-nowrap">
                                      {lang === 'hi' ? 'जमा:' : 'Paid:'} ₹
                                      {paidAmt.toLocaleString('en-IN')}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Items Preview */}
                              {bill.items.length > 0 && (
                                <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 px-2.5 py-1.5 rounded-xl border border-slate-100 dark:border-slate-700/60 truncate">
                                  {bill.items
                                    .map(
                                      (it) =>
                                        `${it.productName} (${
                                          it.cartonQty > 0 ? `${it.cartonQty} Box ` : ''
                                        }${it.pieceQty > 0 ? `${it.pieceQty} Ladi` : ''})`
                                    )
                                    .join(', ')}
                                </div>
                              )}

                              {/* Actions on Bill */}
                              <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                                {onEditBill && (
                                  <button
                                    type="button"
                                    onClick={() => onEditBill(bill)}
                                    className="px-2.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-extrabold text-[11px] flex items-center gap-1 active:scale-95 transition"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>{lang === 'hi' ? 'एडिट' : 'Edit'}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onViewBill(bill)}
                                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 text-slate-700 dark:text-slate-200 font-extrabold text-[11px] flex items-center gap-1 active:scale-95 transition"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{lang === 'hi' ? 'बिल देखें' : 'View Bill'}</span>
                                </button>

                                {!isFullyPaid && (
                                  <>
                                    {pendingAmt > 10 && pendingAmt % 10 !== 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCollectBillId(bill.id);
                                          setCollectAmount(String(Math.floor(pendingAmt / 10) * 10));
                                          setCollectSettleWithWaiver(true);
                                          setShowCollectPanel(true);
                                        }}
                                        className="px-2.5 py-1.5 rounded-xl bg-teal-100 dark:bg-teal-950/80 hover:bg-teal-200 text-teal-900 dark:text-teal-200 border border-teal-300 dark:border-teal-700 font-extrabold text-[11px] flex items-center gap-1 active:scale-95 transition"
                                      >
                                        <span>
                                          {lang === 'hi'
                                            ? `✨ ₹${Math.floor(pendingAmt / 10) * 10} छुट्टा सेटल`
                                            : `✨ ₹${Math.floor(pendingAmt / 10) * 10} Settle`}
                                        </span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCollectBillId(bill.id);
                                        setCollectAmount(String(pendingAmt));
                                        setCollectSettleWithWaiver(false);
                                        setShowCollectPanel(true);
                                      }}
                                      className="px-2.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/80 hover:bg-amber-200 text-amber-900 dark:text-amber-300 font-extrabold text-[11px] flex items-center gap-1 active:scale-95 transition"
                                    >
                                      <IndianRupee className="w-3.5 h-3.5" />
                                      <span>{lang === 'hi' ? 'आंशिक / छूट सेटल' : 'Part / Waiver'}</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => onSettleUdhar(bill.id)}
                                      className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] flex items-center gap-1 active:scale-95 transition shadow-2xs"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>{lang === 'hi' ? 'पूरा चुकता' : 'Settle Full'}</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* Payments History Grouped by Date */
          groupedPaymentsByDate.length === 0 ? (
            <div className="bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-8 text-center space-y-2">
              <Wallet className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                {lang === 'hi'
                  ? 'अभी तक कोई पेमेंट रिकॉर्ड नहीं है।'
                  : 'No payment history recorded yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {groupedPaymentsByDate.map((group) => {
                const collapseKey = `pay-${group.dateKey}`;
                const isCollapsed = !!collapsedDates[collapseKey];

                return (
                  <div
                    key={group.dateKey}
                    className="bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700/90 rounded-2xl overflow-hidden shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => toggleDateCollapse(collapseKey)}
                      className="w-full px-3.5 py-2.5 bg-slate-50/90 dark:bg-slate-800/90 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-700/70 text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        )}
                        <span className="font-black text-xs text-slate-800 dark:text-slate-100 truncate">
                          {group.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 shrink-0">
                          {group.payments.length} {lang === 'hi' ? 'एंट्री' : 'Entries'}
                        </span>
                      </div>
                      <span className="font-black text-xs text-emerald-600 dark:text-emerald-400 shrink-0">
                        +₹{group.totalAmount.toLocaleString('en-IN')}
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
                        {group.payments.map((pay) => (
                          <div
                            key={pay.id}
                            className={`p-3.5 flex items-center justify-between gap-2 ${
                              !pay.isDirectSale
                                ? 'border-l-4 border-l-orange-500 bg-orange-50/30 dark:bg-orange-950/15'
                                : ''
                            }`}
                          >
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-extrabold text-xs text-slate-900 dark:text-white">
                                  {pay.billNumber ? `#${pay.billNumber}` : selectedCustomer.name}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                                    pay.isDirectSale
                                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                      : 'bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-300 border border-orange-300 dark:border-orange-700'
                                  }`}
                                >
                                  {pay.isDirectSale
                                    ? lang === 'hi'
                                      ? `नकद/तुरंत (${pay.paymentMethod.toUpperCase()})`
                                      : `Direct (${pay.paymentMethod.toUpperCase()})`
                                    : lang === 'hi'
                                    ? `उधार वसूली (${pay.paymentMethod.toUpperCase()})`
                                    : `Udhar Collection (${pay.paymentMethod.toUpperCase()})`}
                                </span>
                              </div>
                              {pay.notes && (
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  {pay.notes}
                                </p>
                              )}
                            </div>
                            <span className="font-black text-sm text-emerald-600 dark:text-emerald-400 shrink-0">
                              +₹{pay.amount.toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    );
  }

  // ============================================================================
  // VIEW A: FULL-PAGE ALL CUSTOMERS LEDGER DIRECTORY (NO POPUP!)
  // ============================================================================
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

        <button
          type="button"
          onClick={() => setShowAddCustomerForm(!showAddCustomerForm)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-2xs active:scale-95 transition"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>{lang === 'hi' ? '+ नया ग्राहक जोड़ें' : '+ Add Customer'}</span>
        </button>
      </div>

      {/* Inline Add New Customer Form (Full Page Section, No Popup!) */}
      {showAddCustomerForm && (
        <form
          onSubmit={handleAddNewCustomer}
          className="bg-white dark:bg-slate-800 border-2 border-emerald-500/80 rounded-2xl p-4 space-y-3 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-2">
            <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <UserPlus className="w-4 h-4 text-emerald-600" />
              <span>
                {lang === 'hi'
                  ? 'नया ग्राहक खाता / प्रोफाइल बनाएं'
                  : 'Create New Customer Profile'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowAddCustomerForm(false)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                {lang === 'hi' ? 'ग्राहक / दुकान का नाम *' : 'Customer / Shop Name *'}
              </label>
              <input
                type="text"
                required
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder={lang === 'hi' ? 'जैसे: रमेश किराना स्टोर' : 'e.g. Ramesh Kirana Store'}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                {lang === 'hi' ? 'मोबाइल नंबर' : 'Phone Number'}
              </label>
              <input
                type="tel"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                placeholder="9876543210"
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
              {lang === 'hi' ? 'ग्राहक का पता (Address)' : 'Customer Address'}
            </label>
            <input
              type="text"
              value={newCustAddress}
              onChange={(e) => setNewCustAddress(e.target.value)}
              placeholder={lang === 'hi' ? 'बाज़ार, गली या शहर का नाम' : 'Market, Street or City'}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
              {lang === 'hi' ? 'अन्य विवरण / नोट्स' : 'Other Details / Notes'}
            </label>
            <input
              type="text"
              value={newCustNotes}
              onChange={(e) => setNewCustNotes(e.target.value)}
              placeholder={lang === 'hi' ? 'थोक ग्राहक, GST आदि' : 'Wholesale buyer, GST, etc.'}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-xs active:scale-95 transition flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>{lang === 'hi' ? 'ग्राहक सेव करें' : 'Save Customer Profile'}</span>
          </button>
        </form>
      )}

      {/* Overall Ledger Hero Summary */}
      <div className="bg-gradient-to-br from-indigo-700 via-indigo-800 to-slate-900 text-white rounded-2xl p-4 shadow-md space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Users className="w-5 h-5 text-indigo-200" />
            </div>
            <div>
              <h2 className="text-base font-black leading-tight">
                {lang === 'hi' ? 'ग्राहक खाता लेजर (Customer Ledger)' : 'Customer Ledger & Profiles'}
              </h2>
              <p className="text-[11px] text-indigo-200 font-medium">
                {lang === 'hi'
                  ? 'ग्राहक पर टैप करके पूरी प्रोफाइल, पता और बिल देखें'
                  : 'Tap any customer to open full profile, address & bills'}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-white/15 text-xs font-black">
            {globalSummary.totalCustomers} {lang === 'hi' ? 'ग्राहक' : 'Customers'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white/10 rounded-xl p-2.5 border border-white/10">
            <span className="text-[10px] text-indigo-200 font-bold block">
              {lang === 'hi' ? 'कुल व्यापार' : 'Total Business'}
            </span>
            <span className="text-sm font-black text-white block mt-0.5">
              ₹{globalSummary.totalBusiness.toLocaleString('en-IN')}
            </span>
          </div>

          <div className="bg-emerald-500/20 rounded-xl p-2.5 border border-emerald-400/30">
            <span className="text-[10px] text-emerald-200 font-bold block">
              {lang === 'hi' ? 'कुल प्राप्त' : 'Total Paid'}
            </span>
            <span className="text-sm font-black text-emerald-300 block mt-0.5">
              ₹{globalSummary.totalPaid.toLocaleString('en-IN')}
            </span>
          </div>

          <div className="bg-rose-500/25 rounded-xl p-2.5 border border-rose-400/40">
            <span className="text-[10px] text-rose-200 font-bold block">
              {lang === 'hi' ? 'कुल बाकी उधार' : 'Total Pending'}
            </span>
            <span className="text-sm font-black text-rose-300 block mt-0.5">
              ₹{globalSummary.totalPending.toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      </div>

      {/* Search & Filter Tabs */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'ग्राहक का नाम, नंबर या पता खोजें...'
                : 'Search customer by name, phone or address...'
            }
            className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl pl-10 pr-9 py-2.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 shadow-2xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-2.5 p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setDirectoryFilter('all')}
            className={`py-2 px-2 rounded-lg font-extrabold text-[11px] transition ${
              directoryFilter === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'hi'
              ? `सभी ग्राहक (${aggregatedCustomers.length})`
              : `All (${aggregatedCustomers.length})`}
          </button>

          <button
            type="button"
            onClick={() => setDirectoryFilter('pending')}
            className={`py-2 px-2 rounded-lg font-extrabold text-[11px] transition ${
              directoryFilter === 'pending'
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'hi'
              ? `बाकी उधार (${globalSummary.pendingCustomersCount})`
              : `Pending (${globalSummary.pendingCustomersCount})`}
          </button>

          <button
            type="button"
            onClick={() => setDirectoryFilter('settled')}
            className={`py-2 px-2 rounded-lg font-extrabold text-[11px] transition ${
              directoryFilter === 'settled'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'hi'
              ? `चुकता (${aggregatedCustomers.length - globalSummary.pendingCustomersCount})`
              : `Settled (${aggregatedCustomers.length - globalSummary.pendingCustomersCount})`}
          </button>
        </div>
      </div>

      {/* Customer Directory Cards */}
      {filteredCustomers.length === 0 ? (
        <div className="bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-8 text-center space-y-2">
          <Users className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
            {lang === 'hi'
              ? 'कोई ग्राहक नहीं मिला। ऊपर "+ नया ग्राहक जोड़ें" पर टैप करें।'
              : 'No customers found. Tap "+ Add Customer" above to add one.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCustomers.map((cust) => (
            <div
              key={cust.normKey}
              onClick={() => handleSelectCustomer(cust)}
              role="button"
              tabIndex={0}
              className="bg-white dark:bg-slate-800/90 hover:bg-slate-50/90 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-3.5 shadow-2xs transition cursor-pointer active:scale-[0.99]"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl font-black text-sm flex items-center justify-center shrink-0 shadow-2xs ${
                      cust.totalPending > 0
                        ? 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                        : 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    }`}
                  >
                    {cust.name.slice(0, 2).toUpperCase()}
                  </div>

                  <div className="min-w-0">
                    <h3 className="font-black text-sm text-slate-900 dark:text-white truncate">
                      {cust.name}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                      {cust.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          {cust.phone}
                        </span>
                      )}
                      {cust.address && (
                        <span className="flex items-center gap-1 truncate max-w-[170px]">
                          <MapPin className="w-3 h-3 text-amber-500 shrink-0" />
                          {cust.address}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10px] font-extrabold">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {lang === 'hi' ? 'व्यापार:' : 'Biz:'} ₹
                        {cust.totalBusiness.toLocaleString('en-IN')}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                        {lang === 'hi' ? 'चुकता:' : 'Paid:'} {cust.paidBills.length}{' '}
                        {lang === 'hi' ? 'बिल' : 'Bills'}
                      </span>
                      {cust.unpaidBills.length > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 whitespace-nowrap">
                          {lang === 'hi' ? 'बाकी:' : 'Unpaid:'} {cust.unpaidBills.length}{' '}
                          {lang === 'hi' ? 'बिल' : 'Bills'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  {cust.totalPending > 0 ? (
                    <div className="inline-flex flex-col items-end">
                      <span className="text-[10px] font-extrabold text-rose-600 dark:text-rose-400 uppercase flex items-center gap-0.5 whitespace-nowrap">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        {lang === 'hi' ? 'बाकी उधार' : 'Pending'}
                      </span>
                      <span className="text-sm font-black text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        ₹{cust.totalPending.toLocaleString('en-IN')}
                      </span>
                    </div>
                  ) : (
                    <div className="inline-flex flex-col items-end">
                      <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 uppercase flex items-center gap-0.5 whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        {lang === 'hi' ? 'चुकता' : 'Settled'}
                      </span>
                      <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        ₹0 {lang === 'hi' ? 'बाकी' : 'Due'}
                      </span>
                    </div>
                  )}
                  <span className="block text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400 mt-2 whitespace-nowrap">
                    {lang === 'hi' ? 'प्रोफाइल खोलें →' : 'Open Profile →'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
