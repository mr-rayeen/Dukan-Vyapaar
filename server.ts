import http from 'http';
import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '30mb' }));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'DukaanVyapar Server' });
});

// Gemini OCR Purchase Bill & Billing Cart List Extraction
app.post('/api/ocr-bill', async (req, res) => {
  try {
    const {
      imageBase64,
      mimeType = 'image/jpeg',
      mode = 'purchase_bill',
      catalogProducts = [],
    } = req.body;

    if (!imageBase64) {
      return res.status(400).json({ error: 'imageBase64 is required' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: 'Missing GEMINI_API_KEY',
        message: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    // Clean base64 data url prefix if present and detect actual mimeType
    let effectiveMimeType = mimeType;
    let cleanBase64 = imageBase64;
    if (imageBase64.includes(',')) {
      const [header, dataPart] = imageBase64.split(',');
      cleanBase64 = dataPart;
      const mimeMatch = header.match(/data:([^;]+);/);
      if (mimeMatch && mimeMatch[1]) {
        effectiveMimeType = mimeMatch[1];
      }
    }

    const isCartListMode = mode === 'cart_list';
    const compactCatalog = Array.isArray(catalogProducts)
      ? catalogProducts.slice(0, 250).map((p: any) => ({
          id: p.id,
          name: p.name,
          hindi: p.hindiName || '',
        }))
      : [];

    const promptText = isCartListMode
      ? `You are scanning a customer's handwritten or printed order slip / item list with quantities for a retail/wholesale Namkeen & Grocery shop.
Available Shop Inventory Catalog (JSON):
${JSON.stringify(compactCatalog)}

Extract every item and its quantity from the image and match each item to the closest product from the Available Shop Inventory Catalog above (matching English, Hindi, Hinglish, abbreviations, or partial names).
Return ONLY valid JSON with this exact structure:
{
  "customerName": "Customer name if written at top of slip, else empty string",
  "items": [
    {
      "rawName": "Item name as written on the slip",
      "matchedProductId": "Exact id from Available Shop Inventory Catalog if matched, else empty string",
      "cartonQty": 0,
      "pieceQty": 5
    }
  ]
}
Rules:
- Extract EVERY item written on the list.
- If a number is written without a unit (e.g. "Aloo Bhujia 5", "Gupchup - 4", "Moranko 6") or says "Ladi" / "Pcs" / "Packet", put that number in "pieceQty" and set "cartonQty": 0.
- ONLY put a number in "cartonQty" if "Box", "Carton", "Peti", "Bag", or "Bori" is explicitly written for that item (e.g. "2 Box Pola" -> cartonQty: 2, pieceQty: 0).
- If no quantity is written next to an item name, default to cartonQty: 0, pieceQty: 1.`
      : `Extract all line items from this wholesale/retail purchase bill or estimate into a JSON object.
Return ONLY valid JSON with this exact structure:
{
  "supplierName": "Billed to / Supplier / Party name on bill",
  "invoiceNumber": "Bill or Estimate number if present, else EST-001",
  "invoiceDate": "YYYY-MM-DD",
  "totalBillAmount": 0,
  "items": [
    {
      "productName": "Exact item description from bill",
      "cartonQty": 10,
      "pieceQty": 0,
      "rate": 820,
      "rateType": "carton",
      "totalAmount": 8200,
      "suggestedPackSize": 21,
      "category": "Namkeen",
      "confidence": "high"
    }
  ]
}
Rules:
- Extract EVERY row in the table in exact order.
- QTY column is cartonQty (boxes/bags/peti), pieceQty is 0 unless loose pieces are specified.
- Price column is rate (rateType: "carton"), Amount column is totalAmount.
- For category, pick one of: "Namkeen", "Snacks & Chips", "Kurkure & Fryums", "Biscuit", "Confectionery", "Spices & Masala", "General".
- For suggestedPackSize, use 21 for Namkeen/Mixture/Peanut/Bhujia/Chips/Snacks unless another pack size is clear.`;

    const contentsPayload = {
      parts: [
        {
          inlineData: {
            mimeType: effectiveMimeType,
            data: cleanBase64,
          },
        },
        {
          text: promptText,
        },
      ],
    };

    const callModel = async (modelName: string, thinkingLevel: ThinkingLevel) => {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: contentsPayload,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel },
        },
      });
      const text = response?.text?.trim();
      if (!text) {
        throw new Error(`Empty response from ${modelName}`);
      }
      const cleaned = text
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const parsed = JSON.parse(cleaned);
      if (!parsed || !Array.isArray(parsed.items)) {
        throw new Error(`Invalid JSON structure from ${modelName}`);
      }
      return parsed;
    };

    let parsedResult: any = null;
    try {
      parsedResult = await Promise.any([
        callModel('gemini-3.1-flash-lite', ThinkingLevel.MINIMAL),
        callModel('gemini-4-hydrogen', ThinkingLevel.LOW),
      ]);
    } catch {
      const fallbackRes = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: contentsPayload,
        config: {
          responseMimeType: 'application/json',
        },
      });
      const cleaned = (fallbackRes?.text || '{}')
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      parsedResult = JSON.parse(cleaned);
    }

    return res.json(parsedResult);
  } catch (error: any) {
    return res.status(500).json({
      error: 'Failed to process image',
      message: error?.message || 'Unknown error',
    });
  }
});

// Dev / Prod static serving
if (process.env.NODE_ENV !== 'production') {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: false,
      watch: null,
    },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static(path.resolve(__dirname, 'dist')));
  app.get('*', (req, res) => {
    res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
  });
}

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`DukaanVyapar server running on http://0.0.0.0:${PORT}`);
});
