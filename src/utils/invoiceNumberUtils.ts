const NEXT_INVOICE_NUMBER_STORAGE_KEY = 'dukaan_next_invoice_number_v1';

/**
 * Advances the series prefix letter on rollover past 100.
 * Explicitly follows user's series rule: D100 -> F01 (and standard A->B->C->D->F->G...->Z->A).
 */
function advanceSeriesLetters(letters: string): string {
  const isLower = letters === letters.toLowerCase();
  const upper = letters.toUpperCase();

  if (upper === 'D') {
    return isLower ? 'f' : 'F';
  }

  // Standard alphabetical increment from right to left
  const chars = upper.split('');
  let carry = true;
  for (let i = chars.length - 1; i >= 0 && carry; i--) {
    const code = chars[i].charCodeAt(0);
    if (code >= 65 && code < 90) {
      let nextChar = String.fromCharCode(code + 1);
      // Skip E only if D was directly incremented above; handle standard here
      chars[i] = nextChar;
      carry = false;
    } else if (code === 90) {
      chars[i] = 'A';
    }
  }
  const result = carry ? `A${chars.join('')}` : chars.join('');
  return isLower ? result.toLowerCase() : result;
}

/**
 * Computes the next automatic invoice number from the current one.
 *
 * Examples:
 * - "INV-2026-D56" -> "INV-2026-D57"
 * - "INV-2026-D99" -> "INV-2026-D100"
 * - "INV-2026-D100" -> "INV-2026-F01"
 * - "INV-2026-F01" -> "INV-2026-F02"
 * - "INV-2026-3673" -> "INV-2026-3674"
 */
export function getNextInvoiceNumber(currentNumber: string): string {
  const trimmed = (currentNumber || '').trim();
  if (!trimmed) {
    return `INV-${new Date().getFullYear()}-1001`;
  }

  // 1. Series with attached letter(s) + digits at the end (e.g. INV-2026-D56, D100, F01)
  const seriesMatch = trimmed.match(/^(.*?)([A-Za-z]+)(\d+)$/);
  if (seriesMatch) {
    const [, prefix, letters, digitStr] = seriesMatch;
    const num = parseInt(digitStr, 10);

    // Rollover when >= 100 (e.g. D100 -> F01, F100 -> G01)
    if (num >= 100) {
      const nextLetters = advanceSeriesLetters(letters);
      return `${prefix}${nextLetters}01`;
    }

    const nextNum = num + 1;
    // Preserve leading zeros (e.g. F01 -> F02, D09 -> D10) and allow 99 -> 100
    const nextDigits =
      digitStr.startsWith('0') || digitStr.length >= 2
        ? String(nextNum).padStart(digitStr.length, '0')
        : String(nextNum);

    return `${prefix}${letters}${nextDigits}`;
  }

  // 2. Numeric trailing suffix (e.g. INV-2026-3673 -> INV-2026-3674)
  const numericMatch = trimmed.match(/^(.*?)(\d+)$/);
  if (numericMatch) {
    const [, prefix, digitStr] = numericMatch;
    const num = parseInt(digitStr, 10);
    const nextNum = num + 1;
    const nextDigits = digitStr.startsWith('0')
      ? String(nextNum).padStart(digitStr.length, '0')
      : String(nextNum);
    return `${prefix}${nextDigits}`;
  }

  // 3. Fallback if no trailing digits
  return `${trimmed}-1`;
}

export function getStoredNextInvoiceNumber(): string | null {
  try {
    const raw = localStorage.getItem(NEXT_INVOICE_NUMBER_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveNextInvoiceNumber(nextNumber: string): void {
  try {
    const clean = (nextNumber || '').trim();
    if (clean) {
      localStorage.setItem(NEXT_INVOICE_NUMBER_STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(NEXT_INVOICE_NUMBER_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}
