import jsPDF from 'jspdf';
import { Bill, ShopSettings } from '../types';
import { getCleanQrDataUrl } from './upiQrUtils';
import { getBillInvoiceDisplayRows } from './mixBoxUtils';
import { buildCustomerDirectory, normalizeForSpaceInsensitiveSearch } from './searchUtils';

/**
 * GST State Code Map for standard Indian states
 */
const GST_STATE_MAP: Record<string, string> = {
  '01': 'Jammu & Kashmir (01)',
  '02': 'Himachal Pradesh (02)',
  '03': 'Punjab (03)',
  '04': 'Chandigarh (04)',
  '05': 'Uttarakhand (05)',
  '06': 'Haryana (06)',
  '07': 'Delhi (07)',
  '08': 'Rajasthan (08)',
  '09': 'Uttar Pradesh (09)',
  '10': 'Bihar (10)',
  '11': 'Sikkim (11)',
  '19': 'West Bengal (19)',
  '20': 'Jharkhand (20)',
  '21': 'Odisha (21)',
  '22': 'Chhattisgarh (22)',
  '23': 'Madhya Pradesh (23)',
  '24': 'Gujarat (24)',
  '27': 'Maharashtra (27)',
  '29': 'Karnataka (29)',
  '32': 'Kerala (32)',
  '33': 'Tamil Nadu (33)',
  '36': 'Telangana (36)',
  '37': 'Andhra Pradesh (37)',
};

/**
 * Sanitize text for jsPDF standard Helvetica (WinAnsi/ASCII) font.
 * When jsPDF encounters any non-Latin-1 character (like Hindi Devanagari, ₹, or ✂),
 * it switches the entire text line into raw UTF-16BE bytes, causing double-spaced letters
 * ("W h o l e s a l e") and garbled ASCII symbols ("% K 5 + A 0 5? M0G$>").
 */
function sanitizePdfText(raw: string | undefined | null, fallback: string = ''): string {
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/₹/g, 'Rs. ')
    .replace(/[•·]/g, '|')
    .replace(/[➔→]/g, '->')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s|,-]+|[\s|,-]+$/g, '')
    .trim();
  return cleaned || fallback;
}

/**
 * Helper to draw dashed lines safely across all jsPDF versions
 */
function drawDashedHLine(
  doc: jsPDF,
  startX: number,
  endX: number,
  y: number,
  dash: number = 2,
  gap: number = 1.5
): void {
  let curX = startX;
  while (curX < endX) {
    const nextX = Math.min(curX + dash, endX);
    doc.line(curX, y, nextX, y);
    curX = nextX + gap;
  }
}

/**
 * Determine Place of Supply based on GSTIN or address
 */
function getPlaceOfSupply(settings: ShopSettings): string {
  if (settings.gstNumber && settings.gstNumber.length >= 2) {
    const code = settings.gstNumber.substring(0, 2);
    if (GST_STATE_MAP[code]) {
      return GST_STATE_MAP[code];
    }
  }

  // Check state mentioned in address
  const addr = (settings.address || '').toLowerCase();
  if (addr.includes('uttar pradesh') || addr.includes('up') || addr.includes('farrukhabad')) {
    return 'Uttar Pradesh (09)';
  }
  if (addr.includes('delhi')) return 'Delhi (07)';
  if (addr.includes('bihar')) return 'Bihar (10)';
  if (addr.includes('madhya pradesh') || addr.includes('mp')) return 'Madhya Pradesh (23)';
  if (addr.includes('maharashtra')) return 'Maharashtra (27)';
  if (addr.includes('rajasthan')) return 'Rajasthan (08)';

  return 'Uttar Pradesh (09)';
}

/**
 * Render a complete invoice copy block (Header, Details, Items Table, Totals, Footer)
 */
function renderInvoiceBlock(
  doc: jsPDF,
  bill: Bill,
  settings: ShopSettings,
  copyLabel: string, // e.g. 'ORIGINAL / STORE COPY' or 'DUPLICATE / CUSTOMER COPY'
  startY: number,
  isHalfPage: boolean,
  qrDataUrl?: string | null
): number {
  const leftX = 14;
  const rightX = 196;
  const centerX = 105;

  let y = startY;

  // 1. Top Tags: TAX INVOICE (Left) & COPY TYPE (Right)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalfPage ? 6.5 : 7.5);
  doc.setTextColor(100, 116, 139); // Slate 500
  doc.text('TAX INVOICE', leftX, y);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59); // Slate 800
  doc.text(copyLabel, rightX, y, { align: 'right' });
  y += isHalfPage ? 4.5 : 6;

  // 2. Shop Header (Centered, bold emerald green title)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalfPage ? 12 : 15);
  doc.setTextColor(4, 120, 87); // Emerald 700 (#047857)
  doc.text(
    sanitizePdfText(settings.shopName, 'S S Point Namkeen & Confectionery'),
    centerX,
    y,
    { align: 'center' }
  );
  y += isHalfPage ? 4 : 5;

  // Tagline (Sanitized so Hindi / Unicode characters never trigger garbled UTF-16 spacing in jsPDF)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalfPage ? 7.5 : 8.5);
  doc.setTextColor(71, 85, 105); // Slate 600
  doc.text(
    sanitizePdfText(settings.tagline, 'Wholesale & Retail Groceries'),
    centerX,
    y,
    { align: 'center' }
  );
  y += isHalfPage ? 3.5 : 4.5;

  // Address & Phone
  const cleanAddr = sanitizePdfText(settings.address, 'Farrukhabad');
  const cleanPhone = sanitizePdfText(settings.phone, '');
  const addrText = cleanPhone ? `${cleanAddr} | Mob: ${cleanPhone}` : cleanAddr;
  doc.text(addrText, centerX, y, { align: 'center' });

  // GSTIN
  if (settings.gstNumber) {
    y += isHalfPage ? 3.5 : 4.5;
    doc.text(`GSTIN: ${sanitizePdfText(settings.gstNumber)}`, centerX, y, { align: 'center' });
  }

  y += isHalfPage ? 2.5 : 4;

  // 3. Solid Green Line Separator
  doc.setDrawColor(4, 120, 87); // Emerald 700
  doc.setLineWidth(0.4);
  doc.line(leftX, y, rightX, y);
  y += isHalfPage ? 4 : 5.5;

  // 4. Invoice & Customer Metadata Grid
  doc.setFontSize(isHalfPage ? 7.5 : 8.5);

  // Left Column
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42); // Slate 900
  doc.text(`INVOICE: ${bill.billNumber}`, leftX, y);

  // Right Column: Date
  const dateObj = new Date(bill.createdAt);
  const formattedDate = `${dateObj.toLocaleDateString('en-US')} ${dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  doc.text(`Date: ${formattedDate}`, rightX, y, { align: 'right' });
  y += isHalfPage ? 3.8 : 4.8;

  // Customer Name & Place of Supply
  doc.text(`Customer: ${sanitizePdfText(bill.customerName, 'Cash Customer')}`, leftX, y);
  const placeOfSupply = getPlaceOfSupply(settings);
  doc.text(`Place of Supply: ${placeOfSupply}`, rightX, y, { align: 'right' });
  y += isHalfPage ? 3.8 : 4.6;

  // Customer Address & Phone (resolve from saved customer directory if missing on older bill)
  let rawAddress = bill.customerAddress?.trim() || '';
  let rawPhone = bill.customerPhone?.trim() || '';
  if ((!rawAddress || !rawPhone) && bill.customerName) {
    const normCust = normalizeForSpaceInsensitiveSearch(bill.customerName);
    if (normCust && normCust !== 'cashcustomer' && normCust !== 'cash') {
      const matchedCust = buildCustomerDirectory().find(
        (c) => normalizeForSpaceInsensitiveSearch(c.name) === normCust
      );
      if (!rawAddress && matchedCust?.address) {
        rawAddress = matchedCust.address.trim();
      }
      if (!rawPhone && matchedCust?.phone) {
        rawPhone = matchedCust.phone.trim();
      }
    }
  }

  const cleanCustomerAddress = sanitizePdfText(rawAddress, '');
  if (cleanCustomerAddress) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59); // Slate 800
    doc.text(`Address: ${cleanCustomerAddress}`, leftX, y);
    if (rawPhone) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(`Mob: ${rawPhone}`, rightX, y, { align: 'right' });
    }
    y += isHalfPage ? 3.8 : 4.6;
  }

  // Payment Status
  const isUdhar = bill.paymentMethod === 'udhar';
  const paid = bill.paidAmount || (bill.isUdharPaid ? bill.totalAmount : 0);
  const remaining = Math.max(0, bill.totalAmount - paid);
  const isFullyPaid = !isUdhar || bill.isUdharPaid || remaining === 0;

  let paymentText = 'Payment: CASH';
  if (bill.paymentMethod === 'upi') {
    paymentText = 'Payment: UPI ONLINE';
  } else if (isUdhar) {
    if (isFullyPaid) {
      paymentText = 'Payment: UDHAR (FULLY SETTLED)';
    } else if (paid > 0) {
      paymentText = `Payment: UDHAR (PART PAID: Rs. ${paid.toFixed(2)} | DUE: Rs. ${remaining.toFixed(2)})`;
    } else {
      paymentText = 'Payment: UDHAR (UNPAID)';
    }
  }

  doc.setFont('helvetica', 'bold');
  if (isUdhar && !isFullyPaid) {
    doc.setTextColor(225, 29, 72); // Rose 600
  } else {
    doc.setTextColor(4, 120, 87); // Emerald 700
  }
  doc.text(paymentText, leftX, y);

  if (rawPhone && !cleanCustomerAddress) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`Mob: ${rawPhone}`, rightX, y, { align: 'right' });
  }

  y += isHalfPage ? 2.5 : 3.5;

  // 5. Full 4-Sided Bordered Items Table
  // Column geometry:
  // Col 1 (Ladi): 14 -> 27 (center 20.5)
  // Col 2 (Item Description): 27 -> 119 (text at 29, wrap width 88)
  // Col 3 (Rate / Pack): 119 -> 147 (text at 121)
  // Col 4 (Quantity): 147 -> 173 (text at 149)
  // Col 5 (Amount): 173 -> 196 (right-aligned at 194)
  const tableLeftX = leftX; // 14
  const tableRightX = rightX; // 196
  const vLine1 = 27;
  const vLine2 = 119;
  const vLine3 = 147;
  const vLine4 = 173;

  const colLadiCenter = (tableLeftX + vLine1) / 2; // 20.5
  const colDesc = vLine1 + 2; // 29
  const colDescWrapWidth = vLine2 - colDesc - 2; // 88
  const colPack = vLine2 + 2; // 121
  const colQty = vLine3 + 2; // 149
  const colAmt = tableRightX - 2; // 194

  const tableTopY = y;
  const headerRowHeight = isHalfPage ? 5.2 : 6.4;

  // Header shaded fill
  doc.setFillColor(241, 245, 249); // Slate 100
  doc.rect(tableLeftX, tableTopY, tableRightX - tableLeftX, headerRowHeight, 'F');

  const headerTextY = tableTopY + (isHalfPage ? 3.6 : 4.4);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalfPage ? 7 : 8);
  doc.setTextColor(30, 41, 59); // Slate 800
  doc.text('Ladi', colLadiCenter, headerTextY, { align: 'center' });
  doc.text('Item Description', colDesc, headerTextY);
  doc.text('Rate / Pack', colPack, headerTextY);
  doc.text('Quantity', colQty, headerTextY);
  doc.text('Amount', colAmt, headerTextY, { align: 'right' });

  y = tableTopY + headerRowHeight;

  // Horizontal line below table header
  doc.setDrawColor(148, 163, 184); // Slate 400
  doc.setLineWidth(0.25);
  doc.line(tableLeftX, y, tableRightX, y);

  // 6. Items Table Rows (Consolidated Mix Boxes + Same-Rate Grouped Ladi Items + Loose Items)
  const displayRows = getBillInvoiceDisplayRows(bill);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalfPage ? 7 : 8);
  doc.setTextColor(15, 23, 42);

  let totalQtySummaryLadi = 0;
  let totalBoxes = 0;
  const rowPadTop = isHalfPage ? 3.3 : 4.2;
  const rowPadBottom = isHalfPage ? 1.6 : 2.2;
  const extraLineStep = isHalfPage ? 3.2 : 4.0;

  displayRows.forEach((row) => {
    totalBoxes += row.cartonQty;
    totalQtySummaryLadi += row.totalPhysicalLadi;

    const isBoldRow = row.isMixBox || Boolean(row.isSameRateGroup);
    let textY = y + rowPadTop;

    // Column 1: Total Ladi for that row / rate
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isHalfPage ? 7.2 : 8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(row.col1LadiText, colLadiCenter, textY, { align: 'center' });

    // Column 3: Rate / Pack Size
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isHalfPage ? 7 : 8);
    doc.text(row.packSizeText, colPack, textY);

    // Column 4: Quantity
    doc.setFont('helvetica', isBoldRow ? 'bold' : 'normal');
    doc.text(row.qtyText, colQty, textY);

    // Column 5: Amount
    doc.text(`Rs. ${row.amount.toFixed(2)}`, colAmt, textY, { align: 'right' });

    // Column 2: Item Description
    if (row.isMixBox && row.bracketBreakdown) {
      const cleanShort = sanitizePdfText(row.shortTitle, '1 Box Mix').toUpperCase();
      const cleanBreakdown = sanitizePdfText(row.bracketBreakdown, '');
      const fullMixTitle = `${cleanShort} (${cleanBreakdown})`;
      const wrappedLines: string[] = doc.splitTextToSize(fullMixTitle, colDescWrapWidth);
      wrappedLines.forEach((lineStr, lineIdx) => {
        if (lineIdx === 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(isHalfPage ? 7 : 8);
          doc.setTextColor(15, 23, 42);
          doc.text(lineStr, colDesc, textY);
        } else {
          textY += extraLineStep;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(isHalfPage ? 6.4 : 7.3);
          doc.setTextColor(51, 65, 85);
          doc.text(lineStr, colDesc, textY);
        }
      });
    } else if (row.isSameRateGroup) {
      const cleanGroupDesc = sanitizePdfText(row.pdfDescription, 'ITEMS');
      const wrappedLines: string[] = doc.splitTextToSize(cleanGroupDesc, colDescWrapWidth);
      wrappedLines.forEach((lineStr, lineIdx) => {
        if (lineIdx === 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(isHalfPage ? 7 : 8);
          doc.setTextColor(15, 23, 42);
        } else {
          textY += extraLineStep;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(isHalfPage ? 6.6 : 7.5);
          doc.setTextColor(30, 41, 59);
        }
        doc.text(lineStr, colDesc, textY);
      });
    } else {
      const rawName = sanitizePdfText(row.pdfDescription, 'ITEM').toUpperCase();
      const wrappedLines: string[] = doc.splitTextToSize(rawName, colDescWrapWidth);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(isHalfPage ? 7 : 8);
      doc.setTextColor(15, 23, 42);
      wrappedLines.forEach((lineStr, lineIdx) => {
        if (lineIdx > 0) {
          textY += extraLineStep;
        }
        doc.text(lineStr, colDesc, textY);
      });
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isHalfPage ? 7 : 8);
    doc.setTextColor(15, 23, 42);

    y = textY + rowPadBottom;
    doc.setDrawColor(203, 213, 225); // Slate 300 row border
    doc.setLineWidth(0.2);
    doc.line(tableLeftX, y, tableRightX, y);
  });

  if ((bill.cartSchemeFreeQty || 0) > 0) {
    const schemeFree = bill.cartSchemeFreeQty || 0;
    totalQtySummaryLadi += schemeFree;
    let textY = y + rowPadTop;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isHalfPage ? 7 : 8);
    doc.setTextColor(194, 65, 12); // Orange 700
    doc.text(`${schemeFree}`, colLadiCenter, textY, { align: 'center' });

    const cleanSchemeProd = sanitizePdfText(bill.cartSchemeFreeProductName, '');
    const schemeDesc = cleanSchemeProd
      ? `SCHEME (${cleanSchemeProd.toUpperCase()})`
      : 'SCHEME';
    const wrappedScheme: string[] = doc.splitTextToSize(schemeDesc, colDescWrapWidth);
    doc.text('Scheme Offer', colPack, textY);
    doc.text(`+${schemeFree} Ladi FREE`, colQty, textY);
    doc.text('FREE (Rs. 0)', colAmt, textY, { align: 'right' });
    wrappedScheme.forEach((lineStr, lineIdx) => {
      if (lineIdx > 0) {
        textY += extraLineStep;
      }
      doc.text(lineStr, colDesc, textY);
    });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    y = textY + rowPadBottom;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(tableLeftX, y, tableRightX, y);
  }

  if ((bill.cartSchemeFreePouchQty || 0) > 0) {
    const schemeFreePouch = bill.cartSchemeFreePouchQty || 0;
    let textY = y + rowPadTop;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isHalfPage ? 7 : 8);
    doc.setTextColor(194, 65, 12); // Orange 700
    doc.text(`${schemeFreePouch}P`, colLadiCenter, textY, { align: 'center' });

    const cleanPouchProd = sanitizePdfText(
      bill.cartSchemeFreePouchProductName || bill.cartSchemeFreeProductName,
      ''
    );
    const pouchDesc = cleanPouchProd
      ? `SCHEME (${cleanPouchProd.toUpperCase()})`
      : 'SCHEME';
    const wrappedPouch: string[] = doc.splitTextToSize(pouchDesc, colDescWrapWidth);
    doc.text('Scheme Offer', colPack, textY);
    doc.text(`+${schemeFreePouch} Pouch FREE`, colQty, textY);
    doc.text('FREE (Rs. 0)', colAmt, textY, { align: 'right' });
    wrappedPouch.forEach((lineStr, lineIdx) => {
      if (lineIdx > 0) {
        textY += extraLineStep;
      }
      doc.text(lineStr, colDesc, textY);
    });

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    y = textY + rowPadBottom;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(tableLeftX, y, tableRightX, y);
  }

  const tableBottomY = y;

  // Draw outer 4-sided table border & vertical column dividers
  doc.setDrawColor(148, 163, 184); // Slate 400
  doc.setLineWidth(0.3);
  doc.rect(tableLeftX, tableTopY, tableRightX - tableLeftX, tableBottomY - tableTopY);
  doc.setLineWidth(0.22);
  doc.line(vLine1, tableTopY, vLine1, tableBottomY);
  doc.line(vLine2, tableTopY, vLine2, tableBottomY);
  doc.line(vLine3, tableTopY, vLine3, tableBottomY);
  doc.line(vLine4, tableTopY, vLine4, tableBottomY);

  y = tableBottomY + (isHalfPage ? 3.5 : 4.5);

  // 7. Summary & Totals + Custom UPI QR Block on Left
  const summaryStartY = y;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalfPage ? 6.5 : 7.5);
  doc.setTextColor(71, 85, 105);

  const mixFreeTotal = (bill.mixBoxes || []).reduce((acc, b) => acc + (b.freeLadiQty || 0), 0);
  const totalFreeAll = (bill.cartSchemeFreeQty || 0) + mixFreeTotal;
  const schemeNote = totalFreeAll > 0 ? ` [Incl. +${totalFreeAll} Free]` : '';
  let qtyString = `${totalQtySummaryLadi} Ladi${schemeNote}`;
  if (totalBoxes > 0) {
    qtyString = `${totalBoxes} Box | Total ${totalQtySummaryLadi} Ladi${schemeNote}`;
  }
  doc.text(`Total Qty: ${qtyString}`, leftX, y);

  // Draw UPI QR Code Box on Left (below Total Items line)
  let qrBottomY = summaryStartY + (isHalfPage ? 4 : 5);
  if (qrDataUrl) {
    try {
      const qrSize = isHalfPage ? 18.5 : 26;
      const qrY = summaryStartY + (isHalfPage ? 1.8 : 2.8);

      // Subtle border around QR & UPI Details box
      const boxWidth = isHalfPage ? 74 : 86;
      const boxHeight = qrSize + (isHalfPage ? 2.4 : 3.4);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.roundedRect(leftX, qrY - 1, boxWidth, boxHeight, 1.5, 1.5);

      doc.addImage(qrDataUrl, 'PNG', leftX + 1.2, qrY, qrSize, qrSize);

      const qrTextX = leftX + qrSize + 3;
      let qrTextY = qrY + (isHalfPage ? 3.8 : 5.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isHalfPage ? 6.5 : 8);
      doc.setTextColor(4, 120, 87); // Emerald 700
      doc.text('SCAN & PAY VIA UPI', qrTextX, qrTextY);

      qrTextY += isHalfPage ? 3.4 : 4.5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isHalfPage ? 6 : 7.2);
      doc.setTextColor(30, 41, 59); // Slate 800
      doc.text(settings.upiPayeeName || 'SALMAN (HDFC BANK LTD)', qrTextX, qrTextY);

      qrTextY += isHalfPage ? 3.2 : 4.2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(isHalfPage ? 5.8 : 7);
      doc.setTextColor(71, 85, 105);
      doc.text(`UPI ID: ${settings.upiId || '9044432619@pz'}`, qrTextX, qrTextY);

      qrTextY += isHalfPage ? 3.2 : 4.2;
      const payableAmt = isUdhar ? remaining : bill.totalAmount;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(`Payable: Rs. ${payableAmt.toFixed(2)}`, qrTextX, qrTextY);

      qrBottomY = qrY + boxHeight;
    } catch {
      // Fallback if image embedding fails
    }
  }

  // Right: Subtotal & Grand Total
  doc.setFontSize(isHalfPage ? 7.5 : 8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Subtotal:', 160, y, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.text(`Rs. ${bill.subtotal.toFixed(2)}`, colAmt, y, { align: 'right' });
  y += isHalfPage ? 3.8 : 4.8;

  if (bill.discount > 0) {
    doc.setFont('helvetica', 'normal');
    doc.text('Discount:', 160, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(225, 29, 72);
    doc.text(`- Rs. ${bill.discount.toFixed(2)}`, colAmt, y, { align: 'right' });
    y += isHalfPage ? 3.8 : 4.8;
  }

  // Grand Total in Emerald Green
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalfPage ? 8.5 : 10);
  doc.setTextColor(4, 120, 87); // Emerald 700
  doc.text('Grand Total:', 160, y, { align: 'right' });
  doc.text(`Rs. ${bill.totalAmount.toFixed(2)}`, colAmt, y, { align: 'right' });
  y += isHalfPage ? 3.5 : 4.5;

  // If Udhar: show paid and remaining balance
  if (isUdhar) {
    doc.setFontSize(isHalfPage ? 7 : 8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(13, 148, 136); // Teal 600
    doc.text('Paid Amount:', 160, y, { align: 'right' });
    doc.text(`Rs. ${paid.toFixed(2)}`, colAmt, y, { align: 'right' });
    y += isHalfPage ? 3.2 : 4;

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(remaining > 0 ? 225 : 4, remaining > 0 ? 29 : 120, remaining > 0 ? 72 : 87);
    doc.text('Balance Due:', 160, y, { align: 'right' });
    doc.text(`Rs. ${remaining.toFixed(2)}`, colAmt, y, { align: 'right' });
    y += isHalfPage ? 3.2 : 4;
  }

  // Ensure footer starts after both the right totals column and left QR block
  y = Math.max(y, qrBottomY);

  const cleanNote = sanitizePdfText(bill.padNotes, '');
  if (cleanNote) {
    y += isHalfPage ? 1.5 : 2.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isHalfPage ? 6.5 : 7.5);
    doc.setTextColor(51, 65, 85);
    const wrappedNote: string[] = doc.splitTextToSize(`Note: ${cleanNote}`, rightX - leftX);
    wrappedNote.forEach((lineStr) => {
      doc.text(lineStr, leftX, y);
      y += isHalfPage ? 2.8 : 3.5;
    });
  }

  // 8. Footer Notes (Centered)
  y += isHalfPage ? 1.5 : 3;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(isHalfPage ? 6 : 7);
  doc.setTextColor(100, 116, 139); // Slate 500
  doc.text('Goods once sold will not be taken back or exchanged.', centerX, y, { align: 'center' });
  y += isHalfPage ? 2.8 : 3.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(isHalfPage ? 6.5 : 7.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Thank You for Shopping With Us!', centerX, y, { align: 'center' });

  // For full-page copies, add Authorized Signatory block at bottom right
  if (!isHalfPage) {
    y += 10;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`For ${settings.shopName || 'Retail Store'}:`, rightX, y, { align: 'right' });
    y += 10;
    doc.text('Authorized Signatory', rightX, y, { align: 'right' });
  }

  return y;
}

/**
 * Draw scissors and cutting dashed line in the middle of A4
 */
function drawCutDivider(doc: jsPDF, y: number): void {
  const leftX = 14;
  const rightX = 196;
  const centerX = 105;

  doc.setDrawColor(148, 163, 184); // Slate 400
  doc.setLineWidth(0.25);

  // Left dashed segment
  drawDashedHLine(doc, leftX, centerX - 35, y, 2.5, 1.8);

  // Center Cut Indicator (Pure ASCII so jsPDF never spaces out letters)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('--- CUT HERE / CUSTOMER COPY ---', centerX, y + 1, { align: 'center' });

  // Right dashed segment
  drawDashedHLine(doc, centerX + 35, rightX, y, 2.5, 1.8);
}

/**
 * Main PDF Generation Entry Point (A4 Size)
 *
 * Mode 1: <= 6 items: Both 'ORIGINAL / STORE COPY' and 'DUPLICATE / CUSTOMER COPY'
 *         fit on a single A4 page with a middle cutting dashed line + UPI QR code.
 *
 * Mode 2: > 6 items: Creates separate pages for 'ORIGINAL / STORE COPY' and
 *         'DUPLICATE / CUSTOMER COPY' so rows and QR code have plenty of breathing room.
 */
export async function generateBillPDF(bill: Bill, settings: ShopSettings): Promise<void> {
  const qrDataUrl = await getCleanQrDataUrl(settings);

  const doc = new jsPDF({
    unit: 'mm',
    format: 'a4', // Standard A4 (210mm x 297mm)
    orientation: 'portrait',
  });

  const displayRows = getBillInvoiceDisplayRows(bill);
  const estimatedVisualLines = displayRows.reduce((acc, r) => {
    const approxWrap = Math.max(1, Math.ceil((r.title || '').length / 46));
    return acc + approxWrap;
  }, 0);
  // If visual lines <= 6, fit both copies + QR code on single A4 page with middle cut line
  const canFitBothOnSingleA4 = estimatedVisualLines <= 6;

  if (canFitBothOnSingleA4) {
    // -------------------------------------------------------------
    // TOP HALF: ORIGINAL / STORE COPY
    // -------------------------------------------------------------
    renderInvoiceBlock(
      doc,
      bill,
      settings,
      'ORIGINAL / STORE COPY',
      9, // Top margin
      true, // Half page mode
      qrDataUrl
    );

    // -------------------------------------------------------------
    // MIDDLE: CUT LINE
    // -------------------------------------------------------------
    const midY = 148.5; // Exactly half of 297mm
    drawCutDivider(doc, midY);

    // -------------------------------------------------------------
    // BOTTOM HALF: DUPLICATE / CUSTOMER COPY
    // -------------------------------------------------------------
    renderInvoiceBlock(
      doc,
      bill,
      settings,
      'DUPLICATE / CUSTOMER COPY',
      midY + 3.5, // Starts at ~152mm
      true, // Half page mode
      qrDataUrl
    );
  } else {
    // -------------------------------------------------------------
    // MULTI-PAGE MODE: SEPARATE PAGES FOR ORIGINAL & DUPLICATE
    // -------------------------------------------------------------
    // Page 1: ORIGINAL / STORE COPY
    renderInvoiceBlock(
      doc,
      bill,
      settings,
      'ORIGINAL / STORE COPY',
      14,
      false, // Full page mode
      qrDataUrl
    );

    // Page 2: DUPLICATE / CUSTOMER COPY
    doc.addPage();
    renderInvoiceBlock(
      doc,
      bill,
      settings,
      'DUPLICATE / CUSTOMER COPY',
      14,
      false, // Full page mode
      qrDataUrl
    );
  }

  // Save PDF with clear semantic naming
  const cleanShopName = (settings.shopName || 'store')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .substring(0, 20);

  const fileName = `invoice_${cleanShopName}_${bill.billNumber}.pdf`;
  doc.save(fileName);
}
