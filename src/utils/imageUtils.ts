import { Product } from '../types';

/**
 * Compresses and resizes an uploaded image file into a crisp, lightweight JPEG Data URL
 * suitable for storing in LocalStorage without hitting storage quota limits.
 */
export function compressProductImage(
  file: File,
  maxDimension = 850,
  quality = 0.8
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

        const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(compressedDataUrl);
      };
      img.src = result;
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Compresses multiple uploaded or captured image files in parallel.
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
 * Auto-generates 3 high-resolution studio product showcase cards using HTML5 Canvas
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

  return themes.map((theme) => {
    const canvas = document.createElement('canvas');
    const W = 720;
    const H = 720;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    // Background Gradient
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, theme.bgStart);
    grad.addColorStop(1, theme.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle decorative circles
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.arc(W - 90, 90, 170, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(80, H - 80, 150, 0, Math.PI * 2);
    ctx.fill();

    // Top Header Pill
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(45, 38, W - 90, 56, 18);
    ctx.fill();

    ctx.fillStyle = theme.accent;
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(theme.badge, 68, 73);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(theme.badgeHi, W - 68, 73);

    // Center Visual Product Card
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.beginPath();
    ctx.roundRect(55, 118, W - 110, 350, 28);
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
    ctx.roundRect(W - 285, 142, 200, 38, 12);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`1 Box = ${packSize} Ladi`, W - 102, 167);

    // Draw distinct graphic icon in middle
    const cx = W / 2;
    const cy = 262;
    if (theme.iconType === 'pack') {
      // Glowing Snack/FMCG Pouch illustration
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
      // Wholesale Carton Box illustration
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
      // Hanging Ladi Strip illustration (3 connected packets)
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
    ctx.roundRect(55, 495, W - 110, 175, 26);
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

    return canvas.toDataURL('image/jpeg', 0.85);
  }).filter(Boolean);
}
