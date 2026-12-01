import { Product } from '../types';

/**
 * Encodes an HTMLCanvasElement into a compact WebP or JPEG Data URL,
 * adaptively stepping down quality if needed so each photo stays lightweight (~18KB-32KB)
 * and never bloats localStorage.
 */
function encodeCanvasCompact(
  canvas: HTMLCanvasElement,
  initialQuality = 0.62,
  maxChars = 42000
): string {
  // Try WebP first (supported in all modern mobile Chrome/Android WebViews, ~40% smaller than JPEG)
  let dataUrl = canvas.toDataURL('image/webp', initialQuality);
  const supportsWebp = dataUrl.startsWith('data:image/webp');
  const mime = supportsWebp ? 'image/webp' : 'image/jpeg';

  if (!supportsWebp) {
    dataUrl = canvas.toDataURL(mime, initialQuality);
  }

  if (dataUrl.length <= maxChars) {
    return dataUrl;
  }

  // Adaptive quality step-down for complex textures
  const qualities = [0.5, 0.4, 0.32];
  for (const q of qualities) {
    dataUrl = canvas.toDataURL(mime, q);
    if (dataUrl.length <= maxChars) {
      return dataUrl;
    }
  }

  // Final dimension downscale if still above maxChars
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = Math.max(240, Math.round(canvas.width * 0.75));
  smallCanvas.height = Math.max(240, Math.round(canvas.height * 0.75));
  const sCtx = smallCanvas.getContext('2d');
  if (sCtx) {
    sCtx.fillStyle = '#FFFFFF';
    sCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
    sCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
    return smallCanvas.toDataURL(mime, 0.45);
  }

  return dataUrl;
}

/**
 * Compresses and resizes an uploaded image file into a crisp, lightweight Data URL
 * suitable for storing in LocalStorage & IndexedDB without hitting storage quota limits.
 */
export function compressProductImage(
  file: File,
  maxDimension = 480,
  quality = 0.62
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Selected file is not a valid image'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Invalid image data'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Failed to decode image'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }

        // Fill white background for transparent PNGs
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const compressedDataUrl = encodeCanvasCompact(canvas, quality);
        resolve(compressedDataUrl);
      };
      img.src = result;
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Re-compresses an existing oversized base64 Data URL in-place to reclaim localStorage quota.
 */
export function recompressDataUrl(
  dataUrl: string,
  maxDimension = 440,
  quality = 0.56
): Promise<string> {
  return new Promise((resolve) => {
    if (!dataUrl || !dataUrl.startsWith('data:image/') || dataUrl.length <= 45000) {
      resolve(dataUrl);
      return;
    }

    const img = new Image();
    img.onerror = () => resolve(dataUrl);
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      resolve(encodeCanvasCompact(canvas, quality, 38000));
    };
    img.src = dataUrl;
  });
}

/**
 * Compresses multiple uploaded or captured image files sequentially.
 */
export async function compressMultipleProductImages(
  files: FileList | File[],
  maxCount = 8
): Promise<string[]> {
  const fileArray = Array.from(files).slice(0, maxCount);
  const results: string[] = [];
  for (const file of fileArray) {
    try {
      const dataUrl = await compressProductImage(file);
      if (dataUrl) results.push(dataUrl);
    } catch {
      // Skip invalid individual file
    }
  }
  return results;
}

/**
 * Returns a clean, deduplicated array of product images from both `product.images` and `product.image`.
 */
export function getProductImages(
  product?: Pick<Product, 'image' | 'images'> | null
): string[] {
  if (!product) return [];
  const list: string[] = [];
  if (Array.isArray(product.images)) {
    for (const img of product.images) {
      if (img && typeof img === 'string' && !list.includes(img)) {
        list.push(img);
      }
    }
  }
  if (product.image && typeof product.image === 'string' && !list.includes(product.image)) {
    list.unshift(product.image);
  }
  return list;
}

/**
 * Auto-generates 3 crisp studio product showcase cards using HTML5 Canvas
 * (1. Front Pack Showcase, 2. Wholesale Carton Box View, 3. Retail Single Ladi View)
 * so shopkeepers can generate instant visual product photos for their inventory carousel.
 */
export function generateProductStudioImages(product: {
  name: string;
  hindiName?: string;
  category?: string;
  packSize: number;
  salePriceCarton: number;
  salePricePiece: number;
}): string[] {
  const title = (product.name || 'Product').trim();
  const subTitle = (product.hindiName || product.category || 'Wholesale FMCG').trim();
  const category = (product.category || 'General').trim();
  const packSize = Math.max(1, Number(product.packSize) || 12);
  const boxPrice = Number(product.salePriceCarton) || 0;
  const ladiPrice = Number(product.salePricePiece) || 0;

  const themes = [
    {
      badge: '1/3 • FRONT PACK VIEW',
      badgeHi: 'फ्रंट पैक शोकेस',
      bgStart: '#0f172a',
      bgEnd: '#1e3a8a',
      accent: '#38bdf8',
      cardBg: '#ffffff',
      highlightLabel: 'RETAIL & WHOLESALE PACK',
      mainMetric: `₹${ladiPrice.toLocaleString('en-IN')} / लड़ी`,
      subMetric: `बॉक्स रेट: ₹${boxPrice.toLocaleString('en-IN')} (${packSize} लड़ी)`,
      iconType: 'pack' as const,
    },
    {
      badge: '2/3 • FULL CARTON BOX VIEW',
      badgeHi: 'होलसेल पेटी / बॉक्स पैक',
      bgStart: '#064e3b',
      bgEnd: '#047857',
      accent: '#34d399',
      cardBg: '#ffffff',
      highlightLabel: `1 FULL BOX = ${packSize} LADI`,
      mainMetric: `₹${boxPrice.toLocaleString('en-IN')} / बॉक्स`,
      subMetric: `प्रति लड़ी औसत: ₹${packSize > 0 ? Math.round((boxPrice / packSize) * 10) / 10 : ladiPrice}`,
      iconType: 'box' as const,
    },
    {
      badge: '3/3 • LOOSE LADI / STRIP VIEW',
      badgeHi: 'खुदरा लड़ी व पैकेट व्यू',
      bgStart: '#4c1d95',
      bgEnd: '#6d28d9',
      accent: '#c084fc',
      cardBg: '#ffffff',
      highlightLabel: 'SINGLE LADI / HANGING STRIP',
      mainMetric: `₹${ladiPrice.toLocaleString('en-IN')} / 1 लड़ी`,
      subMetric: `${category} • मास्टर पैकिंग: ${packSize} लड़ी`,
      iconType: 'strip' as const,
    },
  ];

  return themes
    .map((theme) => {
      const canvas = document.createElement('canvas');
      const W = 480;
      const H = 480;
      const scale = W / 720;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      ctx.save();
      ctx.scale(scale, scale);

      const logicalW = 720;
      const logicalH = 720;

      // Background Gradient
      const grad = ctx.createLinearGradient(0, 0, logicalW, logicalH);
      grad.addColorStop(0, theme.bgStart);
      grad.addColorStop(1, theme.bgEnd);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      // Subtle decorative circles
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.arc(logicalW - 90, 90, 170, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(80, logicalH - 80, 150, 0, Math.PI * 2);
      ctx.fill();

      // Top Header Pill
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.roundRect(45, 38, logicalW - 90, 56, 18);
      ctx.fill();

      ctx.fillStyle = theme.accent;
      ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(theme.badge, 68, 73);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(theme.badgeHi, logicalW - 68, 73);

      // Center Visual Product Card
      ctx.fillStyle = 'rgba(255,255,255,0.97)';
      ctx.beginPath();
      ctx.roundRect(55, 118, logicalW - 110, 350, 28);
      ctx.fill();

      // Category tag inside center card
      ctx.fillStyle = theme.bgEnd;
      ctx.beginPath();
      ctx.roundRect(85, 142, 220, 38, 12);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(category.slice(0, 18).toUpperCase(), 102, 167);

      // Pack size tag on top-right of center card
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.roundRect(logicalW - 285, 142, 200, 38, 12);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`1 Box = ${packSize} Ladi`, logicalW - 102, 167);

      // Draw distinct graphic icon in middle
      const cx = logicalW / 2;
      const cy = 262;
      if (theme.iconType === 'pack') {
        ctx.fillStyle = theme.bgEnd;
        ctx.beginPath();
        ctx.roundRect(cx - 80, cy - 68, 160, 136, 22);
        ctx.fill();

        ctx.fillStyle = theme.accent;
        ctx.fillRect(cx - 80, cy - 68, 160, 18);
        ctx.fillRect(cx - 80, cy + 50, 160, 18);

        ctx.fillStyle = '#ffffff';
        ctx.font = '900 44px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(title.slice(0, 2).toUpperCase(), cx, cy + 16);
      } else if (theme.iconType === 'box') {
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.roundRect(cx - 95, cy - 64, 190, 128, 18);
        ctx.fill();

        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(cx - 95, cy - 22);
        ctx.lineTo(cx + 95, cy - 22);
        ctx.moveTo(cx, cy - 64);
        ctx.lineTo(cx, cy + 64);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '900 28px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${packSize} PCS BOX`, cx, cy + 25);
      } else {
        for (let i = -1; i <= 1; i++) {
          const px = cx + i * 74;
          ctx.fillStyle = theme.bgEnd;
          ctx.beginPath();
          ctx.roundRect(px - 31, cy - 60, 62, 120, 12);
          ctx.fill();

          ctx.fillStyle = theme.accent;
          ctx.beginPath();
          ctx.arc(px, cy, 18, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`#${i + 2}`, px, cy + 6);
        }
      }

      // Product Title & Hindi Subtitle inside white card bottom
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 34px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      const displayTitle = title.length > 24 ? title.slice(0, 22) + '…' : title;
      ctx.fillText(displayTitle, cx, 392);

      ctx.fillStyle = '#475569';
      ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
      const displaySub = subTitle.length > 28 ? subTitle.slice(0, 26) + '…' : subTitle;
      ctx.fillText(displaySub, cx, 434);

      // Bottom Price & Info Banner
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.beginPath();
      ctx.roundRect(55, 495, logicalW - 110, 175, 26);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = theme.accent;
      ctx.font = 'bold 19px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(theme.highlightLabel, cx, 535);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 46px system-ui, -apple-system, sans-serif';
      ctx.fillText(theme.mainMetric, cx, 595);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(theme.subMetric, cx, 642);

      ctx.restore();

      return encodeCanvasCompact(canvas, 0.62, 32000);
    })
    .filter(Boolean);
}
