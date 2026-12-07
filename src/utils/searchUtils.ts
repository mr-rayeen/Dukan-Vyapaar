import { Bill, CustomerRecord } from '../types';
import { getStoredBills, getStoredCustomers } from './storage';

/**
 * Strips all whitespace and lowercases a string so searches work seamlessly
 * even when blank spaces are omitted, added, or placed differently.
 * Example: "Aloo Bhujia" -> "aloobhujia", "ramesh kirana" -> "rameshkirana"
 */
export function normalizeForSpaceInsensitiveSearch(value?: string | null): string {
  if (!value) return '';
  return value.toLowerCase().replace(/\s+/g, '');
}

/**
 * Checks if any target string matches the search query when all blank spaces are removed.
 */
export function matchesSpaceInsensitive(
  query: string,
  ...targets: Array<string | undefined | null>
): boolean {
  const cleanQuery = normalizeForSpaceInsensitiveSearch(query);
  if (!cleanQuery) return true;
  for (const target of targets) {
    if (!target) continue;
    const cleanTarget = normalizeForSpaceInsensitiveSearch(target);
    if (cleanTarget.includes(cleanQuery)) {
      return true;
    }
  }
  return false;
}

export interface CustomerSuggestionItem {
  name: string;
  phone?: string;
  address?: string;
  totalDue: number;
  billsCount: number;
  lastActiveAt: string;
}

/**
 * Builds a unified, deduplicated customer directory from both saved CustomerRecords
 * and all historical Bills (excluding generic "Cash Customer").
 */
export function buildCustomerDirectory(
  bills?: Bill[],
  storedCustomers?: CustomerRecord[]
): CustomerSuggestionItem[] {
  const allBills = bills ?? getStoredBills();
  const allStored = storedCustomers ?? getStoredCustomers();

  const map = new Map<string, CustomerSuggestionItem>();

  // 1. Seed from stored customer database
  allStored.forEach((c) => {
    const cleanName = (c.name || '').trim();
    if (!cleanName) return;
    const normKey = normalizeForSpaceInsensitiveSearch(cleanName);
    if (!normKey || normKey === 'cashcustomer' || normKey === 'cash') return;

    map.set(normKey, {
      name: cleanName,
      phone: c.phone?.trim() || undefined,
      address: c.address?.trim() || undefined,
      totalDue: 0,
      billsCount: 0,
      lastActiveAt: c.updatedAt || c.createdAt || new Date(0).toISOString(),
    });
  });

  // 2. Enrich & merge from all bills
  allBills.forEach((b) => {
    const cleanName = (b.customerName || '').trim();
    if (!cleanName) return;
    const normKey = normalizeForSpaceInsensitiveSearch(cleanName);
    if (!normKey || normKey === 'cashcustomer' || normKey === 'cash') return;

    const existing = map.get(normKey) || {
      name: cleanName,
      phone: b.customerPhone?.trim() || undefined,
      address: b.customerAddress?.trim() || undefined,
      totalDue: 0,
      billsCount: 0,
      lastActiveAt: b.createdAt,
    };

    // Keep the most complete display name, phone & address
    if (cleanName.length > existing.name.length) {
      existing.name = cleanName;
    }
    if (!existing.phone && b.customerPhone?.trim()) {
      existing.phone = b.customerPhone.trim();
    }
    if (!existing.address && b.customerAddress?.trim()) {
      existing.address = b.customerAddress.trim();
    }

    existing.billsCount += 1;
    if (new Date(b.createdAt).getTime() > new Date(existing.lastActiveAt).getTime()) {
      existing.lastActiveAt = b.createdAt;
    }

    if (b.paymentMethod === 'udhar' && !b.isUdharPaid) {
      const paid = b.paidAmount || 0;
      const due = Math.max(0, b.totalAmount - paid);
      existing.totalDue += due;
    }

    map.set(normKey, existing);
  });

  // Sort: customers with pending due or recent activity first
  return Array.from(map.values()).sort((a, b) => {
    const timeDiff = new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Filters customer directory using space-insensitive matching and ranks prefix matches first.
 */
export function filterCustomerSuggestions(
  query: string,
  directory: CustomerSuggestionItem[],
  maxResults: number = 8
): CustomerSuggestionItem[] {
  const cleanQuery = normalizeForSpaceInsensitiveSearch(query);
  if (!cleanQuery) {
    return directory.slice(0, maxResults);
  }

  const matched = directory.filter((c) =>
    matchesSpaceInsensitive(cleanQuery, c.name, c.phone, c.address)
  );

  matched.sort((a, b) => {
    const normA = normalizeForSpaceInsensitiveSearch(a.name);
    const normB = normalizeForSpaceInsensitiveSearch(b.name);
    const startsA = normA.startsWith(cleanQuery) ? 0 : 1;
    const startsB = normB.startsWith(cleanQuery) ? 0 : 1;
    if (startsA !== startsB) return startsA - startsB;
    return new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime();
  });

  return matched.slice(0, maxResults);
}
