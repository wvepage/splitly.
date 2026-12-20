import {
  isSupportedReceiptImageType,
  maxReceiptImageSizeBytes,
  parseReceiptOcrLines,
  parseReceiptScanResult,
} from "../../../../lib/receipt-scan";

export const runtime = "nodejs";

const defaultGeminiModel = "gemini-helium";
const nullableStringSchema = { type: "STRING", nullable: true };
const nullableIntegerSchema = { type: "INTEGER", nullable: true };
const boundingBoxSchema = {
  type: "OBJECT",
  nullable: true,
  properties: {
    x0: { type: "INTEGER" },
    y0: { type: "INTEGER" },
    x1: { type: "INTEGER" },
    y1: { type: "INTEGER" },
  },
  required: ["x0", "y0", "x1", "y1"],
};
const ocrResponseSchema = {
  type: "OBJECT",
  properties: {
    lines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          text: { type: "STRING" },
          bbox: boundingBoxSchema,
          section: {
            type: "STRING",
            enum: ["header", "items", "totals", "footer", "unknown"],
          },
          readingOrder: nullableIntegerSchema,
          rowGroupId: nullableStringSchema,
          cells: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                id: { type: "STRING" },
                text: { type: "STRING" },
                bbox: boundingBoxSchema,
                role: {
                  type: "STRING",
                  enum: [
                    "description",
                    "quantity",
                    "unitPrice",
                    "lineTotal",
                    "summaryLabel",
                    "summaryAmount",
                    "other",
                    "unknown",
                  ],
                },
              },
              required: ["id", "text", "bbox", "role"],
            },
          },
        },
        required: [
          "id",
          "text",
          "bbox",
          "section",
          "readingOrder",
          "rowGroupId",
          "cells",
        ],
      },
    },
  },
  required: ["lines"],
};

const classificationResponseSchema = {
  type: "OBJECT",
  properties: {
    transaction: {
      type: "OBJECT",
      properties: {
        storeName: nullableStringSchema,
        date: nullableStringSchema,
        time: nullableStringSchema,
        cashier: nullableStringSchema,
        transactionNumber: nullableStringSchema,
        paymentMethod: nullableStringSchema,
      },
      required: [
        "storeName",
        "date",
        "time",
        "cashier",
        "transactionNumber",
        "paymentMethod",
      ],
    },
    totals: {
      type: "OBJECT",
      properties: {
        subtotal: nullableIntegerSchema,
        tax: nullableIntegerSchema,
        service: nullableIntegerSchema,
        discount: nullableIntegerSchema,
        total: nullableIntegerSchema,
      },
      required: ["subtotal", "tax", "service", "discount", "total"],
    },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: nullableStringSchema,
          quantity: nullableIntegerSchema,
          unitPrice: nullableIntegerSchema,
          lineTotal: nullableIntegerSchema,
          sourceLineIds: { type: "ARRAY", items: { type: "STRING" } },
          sourceCellIds: { type: "ARRAY", items: { type: "STRING" } },
          footerSourceReason: nullableStringSchema,
          sourceText: { type: "STRING" },
          reviewFields: {
            type: "ARRAY",
            items: {
              type: "STRING",
              enum: ["name", "quantity", "unitPrice", "lineTotal"],
            },
          },
        },
        required: [
          "name",
          "quantity",
          "unitPrice",
          "lineTotal",
          "sourceLineIds",
          "sourceCellIds",
          "footerSourceReason",
          "sourceText",
          "reviewFields",
        ],
      },
    },
    fees: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: nullableStringSchema,
          amount: nullableIntegerSchema,
          includedInTotal: { type: "BOOLEAN", nullable: true },
          category: {
            type: "STRING",
            enum: ["tax", "service", "administrative", "other"],
          },
          sourceLineIds: { type: "ARRAY", items: { type: "STRING" } },
          sourceText: { type: "STRING" },
          reviewFields: {
            type: "ARRAY",
            items: {
              type: "STRING",
              enum: ["feeName", "feeAmount", "includedInTotal"],
            },
          },
        },
        required: [
          "name",
          "amount",
          "includedInTotal",
          "category",
          "sourceLineIds",
          "sourceText",
          "reviewFields",
        ],
      },
    },
    discounts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: nullableStringSchema,
          amount: nullableIntegerSchema,
          sourceLineIds: { type: "ARRAY", items: { type: "STRING" } },
          sourceText: { type: "STRING" },
          reviewFields: {
            type: "ARRAY",
            items: { type: "STRING", enum: ["name", "amount"] },
          },
        },
        required: [
          "name",
          "amount",
          "sourceLineIds",
          "sourceText",
          "reviewFields",
        ],
      },
    },
    totalsSourceLineIds: {
      type: "OBJECT",
      properties: {
        subtotal: { type: "ARRAY", items: { type: "STRING" } },
        tax: { type: "ARRAY", items: { type: "STRING" } },
        service: { type: "ARRAY", items: { type: "STRING" } },
        discount: { type: "ARRAY", items: { type: "STRING" } },
        total: { type: "ARRAY", items: { type: "STRING" } },
      },
      required: ["subtotal", "tax", "service", "discount", "total"],
    },
    totalsReviewFields: {
      type: "ARRAY",
      items: {
        type: "STRING",
        enum: ["subtotal", "tax", "service", "discount", "total"],
      },
    },
    warnings: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: [
    "transaction",
    "totals",
    "items",
    "fees",
    "discounts",
    "totalsSourceLineIds",
    "totalsReviewFields",
    "warnings",
  ],
};

export async function POST(request: Request) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { error: "Permintaan foto tidak dapat dibaca. Pilih ulang foto struk." },
      { status: 400 },
    );
  }

  const image = formData.get("image");
  if (!(image instanceof File)) {
    return Response.json(
      { error: "Pilih foto struk sebelum memprosesnya." },
      { status: 400 },
    );
  }
  if (!isSupportedReceiptImageType(image.type)) {
    return Response.json(
      { error: "Format foto tidak didukung. Gunakan JPEG, PNG, atau WebP." },
      { status: 415 },
    );
  }
  if (image.size > maxReceiptImageSizeBytes) {
    return Response.json(
      { error: "Ukuran foto maksimal 10 MB." },
      { status: 413 },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json(
      {
        error:
          "Layanan identifikasi struk belum tersedia saat ini. Silakan coba lagi nanti.",
      },
      { status: 503 },
    );
  }

  const model = process.env.GEMINI_MODEL || defaultGeminiModel;
  const imageData = Buffer.from(await image.arrayBuffer()).toString("base64");
  let ocrResponse: unknown;

  try {
    ocrResponse = await generateGeminiJson({
      apiKey,
      model,
      image: { mimeType: image.type, data: imageData },
      prompt: [
        "Transcribe every visible receipt line faithfully and preserve the layout's reading order.",
        "Assign each line a unique stable ID such as L001 in reading order. IDs must be unique within this response.",
        "For each line, provide a bounding box using integer coordinates normalized from 0 to 1000, origin at the top-left, x increasing rightward and y increasing downward. Coordinates must enclose only the visible text.",
        "If the line's position cannot be determined confidently, set bbox to null. Never estimate or invent coordinates.",
        "Classify each line as header, items, totals, footer, or unknown. Use unknown if its section is unclear.",
        "Set readingOrder to the 1-based visual reading order, or null if uncertain.",
        "Assign the same rowGroupId to text cells that clearly share one physical row. Use null when row membership is uncertain; do not group by proximity alone.",
        "Where a line contains multiple columns, split clearly distinguishable text into cells with their own bounding boxes and role: description, quantity, unitPrice, lineTotal, summaryLabel, summaryAmount, other, or unknown. Use null cell coordinates or role unknown when uncertain.",
        "Do not treat every number as an item price. Keep item rows separate from subtotal, tax, service charge, discount, and payment total sections.",
        "Include merchant details, products, quantities, prices, subtotals, taxes, service charges, discounts, totals, dates, cashier and transaction details, payment information, and all other printed text.",
        "Preserve spelling, abbreviations, numbers, and currency formatting. Keep wrapped descriptions separate unless their continuation is clear.",
        "If text is unreadable, mark only the unreadable span as [unclear]. Do not guess its text or position.",
      ].join(" "),
      responseSchema: ocrResponseSchema,
    });
  } catch {
    return Response.json(
      {
        error:
          "Gemini gagal membaca seluruh teks pada foto struk. Periksa foto lalu coba lagi.",
      },
      { status: 502 },
    );
  }

  const ocrLines = parseReceiptOcrLines(ocrResponse);
  if (!ocrLines) {
    return Response.json(
      {
        error:
          "Teks pada struk belum terbaca dengan baik. Coba gunakan foto yang lebih jelas.",
      },
      { status: 422 },
    );
  }

  let classificationResponse: unknown;
  try {
    classificationResponse = await generateGeminiJson({
      apiKey,
      model,
      image: { mimeType: image.type, data: imageData },
      prompt: [
        "Classify receipt content using the OCR lines, bounding boxes, row groups, cells, and original image below.",
        "Use sourceLineIds for the exact OCR lines supporting each item, fee, discount, and printed total. Use sourceCellIds for item cells when available. Every reference must match an OCR ID.",
        "Use only lines in the items section as item evidence. Do not use footer lines as item evidence unless they are clearly a wrapped continuation of an item; explain that in footerSourceReason.",
        "Only classify clearly purchased food, drinks, goods, or products as items. Never turn a cashier, phone number, address, WiFi detail, transaction ID, marketing message, subtotal, tax, service charge, discount, or payment total into an item.",
        "Keep distinct products separate. Join wrapped descriptions only when their positions and context clearly show a continuation.",
        "Represent item quantity, unitPrice, and lineTotal as separate fields. For a printed form such as '2 x 25.000 50.000', set quantity to 2, unitPrice to 25000, and lineTotal to 50000. Do not copy a line total into unitPrice.",
        "Use explicit cell roles and horizontal positions to associate item descriptions, quantities, unit prices, and line totals. Do not associate amounts only because they are nearby in the OCR text.",
        "If a field or its source relation is unclear, set that field to null, include its matching reviewFields value, and do not infer it from another amount.",
        "Represent taxes, PB1/PPN, service charges, administration, and other transaction fees separately from products. Include sourceLineIds for each. Set includedInTotal true only when clearly stated, false only when clearly added separately, otherwise null and mark it for review.",
        "Represent each discount or voucher separately from fees and products, with sourceLineIds. Amounts are positive whole numbers in the receipt currency.",
        "For subtotal, tax, service, discount, and payment total, return the printed amount or null, plus a totalsSourceLineIds entry for each amount. Add the field name to totalsReviewFields if the printed value is unreadable or uncertain; omit it when the amount is simply not printed. Never calculate a missing printed amount.",
        "Transaction fields should contain printed store, date, time, cashier, transaction number, and payment method where visible; otherwise use null.",
        "Keep sourceText as the exact supporting text. Include warnings for ambiguous rows, unreadable content, and discounts that may need manual handling.",
        `OCR transcription:\n${JSON.stringify(ocrLines)}`,
      ].join("\n\n"),
      responseSchema: classificationResponseSchema,
    });
  } catch {
    return Response.json(
      {
        error:
          "Gemini gagal mengklasifikasikan data struk. Foto tetap tersedia untuk dicoba kembali.",
      },
      { status: 502 },
    );
  }

  const result = parseReceiptScanResult({
    ...asRecord(classificationResponse),
    ocrLines,
  });
  if (!result) {
    return Response.json(
      {
        error:
          "Data struk tidak terbaca dengan cukup jelas. Coba gunakan foto yang lebih tajam.",
      },
      { status: 422 },
    );
  }

  return Response.json(result);
}

async function generateGeminiJson({
  apiKey,
  model,
  image,
  prompt,
  responseSchema,
}: {
  apiKey: string;
  model: string;
  image: { mimeType: string; data: string };
  prompt: string;
  responseSchema: Record<string, unknown>;
}): Promise<unknown> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              { inlineData: image },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema,
          temperature: 0,
        },
      }),
      signal: AbortSignal.timeout(45_000),
    },
  );
  if (!response.ok) {
    throw new Error(`Gemini request failed with status ${response.status}.`);
  }

  const payload: unknown = await response.json();
  const generatedText = getGeneratedText(payload);
  if (!generatedText) {
    throw new Error("Gemini returned no structured text.");
  }

  try {
    return JSON.parse(generatedText) as unknown;
  } catch {
    throw new Error("Gemini returned invalid JSON.");
  }
}

function getGeneratedText(value: unknown): string | null {
  if (!isRecord(value) || !Array.isArray(value.candidates)) return null;
  const candidate = value.candidates[0];
  if (!isRecord(candidate) || !isRecord(candidate.content)) return null;
  const parts = candidate.content.parts;
  if (!Array.isArray(parts)) return null;

  const text = parts
    .filter(isRecord)
    .map((part) => part.text)
    .find((part): part is string => typeof part === "string");
  return text ?? null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
