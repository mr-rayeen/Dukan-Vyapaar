import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Bill } from '../../types';
import {
  buildCustomerDirectory,
  CustomerSuggestionItem,
  filterCustomerSuggestions,
  normalizeForSpaceInsensitiveSearch,
} from '../../utils/searchUtils';
import { User, Phone, MapPin, Sparkles, Check } from 'lucide-react';

interface CustomerNameAutocompleteProps {
  value: string;
  onChange: (name: string) => void;
  onSelectCustomer?: (customer: { name: string; phone?: string; address?: string }) => void;
  bills?: Bill[];
  placeholder?: string;
  inputClassName?: string;
  iconClassName?: string;
  lang: 'hi' | 'en';
}

export const CustomerNameAutocomplete: React.FC<CustomerNameAutocompleteProps> = ({
  value,
  onChange,
  onSelectCustomer,
  bills,
  placeholder,
  inputClassName,
  iconClassName,
  lang,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Build unified directory from stored customers + all bills whenever dropdown opens or bills change
  const directory = useMemo(() => {
    return buildCustomerDirectory(bills);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bills, isOpen, value]);

  const suggestions = useMemo(() => {
    return filterCustomerSuggestions(value, directory, 6);
  }, [value, directory]);

  // Check if current input already matches an existing customer (space-insensitively)
  const exactExistingMatch = useMemo(() => {
    const cleanVal = normalizeForSpaceInsensitiveSearch(value);
    if (!cleanVal) return null;
    return (
      directory.find((c) => normalizeForSpaceInsensitiveSearch(c.name) === cleanVal) || null
    );
  }, [value, directory]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handlePick = (item: CustomerSuggestionItem) => {
    onChange(item.name);
    if (onSelectCustomer) {
      onSelectCustomer({ name: item.name, phone: item.phone, address: item.address });
    }
    setIsOpen(false);
  };

  const showDropdown =
    isOpen && (suggestions.length > 0 || (value.trim().length > 0 && !exactExistingMatch));

  return (
    <div ref={containerRef} className="relative w-full">
      <User
        className={
          iconClassName ||
          'w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none'
        }
      />
      <input
        type="text"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onFocus={() => setIsOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
        }}
        className={
          inputClassName ||
          'w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-2 py-1.5 text-xs font-semibold text-slate-800 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500'
        }
      />

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto">
          {suggestions.length > 0 && (
            <div className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-[9px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {value.trim()
                  ? lang === 'hi'
                    ? 'पुराने ग्राहक (टैप करके चुनें)'
                    : 'Matching Saved Customers'
                  : lang === 'hi'
                  ? 'हाल के ग्राहक (Recent Customers)'
                  : 'Recent Saved Customers'}
              </span>
              <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                {suggestions.length}
              </span>
            </div>
          )}

          {suggestions.map((item, idx) => {
            const isExact =
              normalizeForSpaceInsensitiveSearch(item.name) ===
              normalizeForSpaceInsensitiveSearch(value);
            return (
              <button
                key={`${item.name}-${idx}`}
                type="button"
                onMouseDown={(e) => {
                  // Prevent input blur before selection
                  e.preventDefault();
                  handlePick(item);
                }}
                onClick={() => handlePick(item)}
                className={`w-full px-2.5 py-2 text-left flex items-center justify-between gap-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800/70 transition ${
                  isExact
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      {item.name}
                    </span>
                    {isExact && (
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                  </div>
                  {item.address && (
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
                      <MapPin className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{item.address}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {item.phone && (
                      <span className="flex items-center gap-0.5 font-semibold">
                        <Phone className="w-2.5 h-2.5" />
                        {item.phone}
                      </span>
                    )}
                    {item.billsCount > 0 && (
                      <span>
                        {item.billsCount} {lang === 'hi' ? 'बिल' : 'bills'}
                      </span>
                    )}
                  </div>
                </div>

                {item.totalDue > 0 ? (
                  <div className="text-right shrink-0">
                    <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 block">
                      {lang === 'hi' ? 'बाकी' : 'Due'}: ₹{item.totalDue.toLocaleString('en-IN')}
                    </span>
                  </div>
                ) : (
                  <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                    {lang === 'hi' ? 'चुनें' : 'Select'}
                  </span>
                )}
              </button>
            );
          })}

          {value.trim().length > 0 && !exactExistingMatch && (
            <div className="px-2.5 py-1.5 bg-emerald-50/60 dark:bg-emerald-950/30 border-t border-emerald-100 dark:border-emerald-900/60 flex items-center gap-1.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
              <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">
                {lang === 'hi'
                  ? `नया ग्राहक "${value.trim()}" बिल सेव होते ही डेटाबेस में जुड़ जाएगा`
                  : `New customer "${value.trim()}" will be auto-saved on billing`}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
