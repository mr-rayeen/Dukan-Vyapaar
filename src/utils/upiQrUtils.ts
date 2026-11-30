import { ShopSettings } from '../types';
import { PROVIDED_UPI_QR_PATH } from './storage';

let cachedQrDataUrl: string | null = null;
let cachedQrSource: string | null = null;

/**
 * Loads the provided UPI QR image (or custom uploaded QR image) and crops
 * the exact QR code matrix with a clean white quiet zone as a base64 PNG data URL.
 * This ensures the QR code on both the Billing screen and generated PDF invoices
 * is crisp, square, and 100% scannable by any UPI app (GPay, PhonePe, Paytm, PayZapp).
 */
export async function getCleanQrDataUrl(settings?: ShopSettings): Promise<string> {
  const src = settings?.customQrImage || PROVIDED_UPI_QR_PATH;

  if (cachedQrDataUrl && cachedQrSource === src) {
    return cachedQrDataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 520;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }

        // Fill clean white background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);

        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;

        // Check if this is the user's provided tall phone screenshot (aspect ratio ~9:20)
        const isProvidedScreenshot =
          src.includes('Screenshot_2025-04-11') || (h > w * 1.65 && w > 300);

        if (isProvidedScreenshot) {
          // Exact QR code square inside the user's HDFC Bank / PayZapp screenshot:
          // Horizontal: 14.5% to 85.5% (width 71%)
          // Vertical: 32.2% to 64.2% (height 32%)
          const sx = Math.round(w * 0.145);
          const sy = Math.round(h * 0.322);
          const sw = Math.round(w * 0.71);
          const sh = Math.round(h * 0.32);

          const pad = 16;
          ctx.drawImage(img, sx, sy, sw, sh, pad, pad, size - pad * 2, size - pad * 2);
        } else {
          // Custom uploaded QR image: fit centered inside square canvas
          const scale = Math.min((size - 24) / w, (size - 24) / h);
          const dw = w * scale;
          const dh = h * scale;
          const dx = (size - dw) / 2;
          const dy = (size - dh) / 2;
          ctx.drawImage(img, 0, 0, w, h, dx, dy, dw, dh);
        }

        const dataUrl = canvas.toDataURL('image/png');
        cachedQrDataUrl = dataUrl;
        cachedQrSource = src;
        resolve(dataUrl);
      } catch {
        resolve(src);
      }
    };

    img.onerror = () => {
      resolve(src);
    };

    img.src = src;
  });
}

/**
 * Synchronously returns the cached cropped QR data URL if already loaded,
 * and triggers background preload if not yet cached.
 */
export function getCachedCleanQrDataUrl(settings?: ShopSettings): string | null {
  const src = settings?.customQrImage || PROVIDED_UPI_QR_PATH;
  if (cachedQrDataUrl && cachedQrSource === src) {
    return cachedQrDataUrl;
  }
  getCleanQrDataUrl(settings).catch(() => {});
  return null;
}

/**
 * Generates a standard UPI payment deep-link URI (upi://pay?...)
 */
export function buildUpiPaymentUri(
  settings: ShopSettings,
  amount?: number,
  billNumber?: string
): string {
  const upiId = (settings.upiId || '9044432619@pz').trim();
  const payee = (settings.upiPayeeName || 'SALMAN').replace(/\(.*\)/, '').trim() || 'SALMAN';
  const params = new URLSearchParams();
  params.set('pa', upiId);
  params.set('pn', payee);
  if (amount && amount > 0) {
    params.set('am', amount.toFixed(2));
  }
  params.set('cu', 'INR');
  if (billNumber) {
    params.set('tn', `Bill ${billNumber}`);
  }
  return `upi://pay?${params.toString()}`;
}

/**
 * Generates a dynamic QR image URL with pre-filled bill amount for UPI apps
 */
export function getDynamicUpiQrImageUrl(
  settings: ShopSettings,
  amount?: number,
  billNumber?: string
): string {
  const uri = buildUpiPaymentUri(settings, amount, billNumber);
  return `https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=10&data=${encodeURIComponent(
    uri
  )}`;
}
