export const maxReceiptImageSizeBytes = 10 * 1024 * 1024;
export const supportedReceiptImageTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type ReceiptReviewField =
  | "name"
  | "price"
  | "quantity"
  | "unitPrice"
  | "lineTotal"
  | "feeName"
  | "feeAmount"
  | "includedInTotal"
  | "amount";

export type ReceiptOcrSection =
  | "header"
  | "items"
  | "totals"
  | "footer"
  | "unknown";

export type ReceiptBoundingBox = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

export type ReceiptOcrCell = {
  id: string;
  text: string;
  bbox: ReceiptBoundingBox | null;
  role:
    | "description"
    | "quantity"
    | "unitPrice"
    | "lineTotal"
    | "summaryLabel"
    | "summaryAmount"
    | "other"
    | "unknown";
};

export type ReceiptOcrLine = {
  id: string;
  text: string;
  bbox: ReceiptBoundingBox | null;
  section: ReceiptOcrSection;
  readingOrder: number | null;
  rowGroupId: string | null;
  cells: ReceiptOcrCell[];
};

export type ReceiptTransactionInfo = {
  storeName: string | null;
  date: string | null;
  time: string | null;
  cashier: string | null;
  transactionNumber: string | null;
  paymentMethod: string | null;
};

export type ReceiptScanTotals = {
  subtotal: number | null;
  tax: number | null;
  service: number | null;
  discount: number | null;
  total: number | null;
};

export type ReceiptScanItem = {
  name: string | null;
  quantity: number | null;
  unitPrice: number | null;
  lineTotal: number | null;
  sourceLineIds: string[];
  sourceCellIds: string[];
  footerSourceReason: string | null;
  sourceText: string;
  reviewFields: ReceiptReviewField[];
};

export type ReceiptScanFee = {
  name: string | null;
  amount: number | null;
  includedInTotal: boolean | null;
  category: "tax" | "service" | "administrative" | "other";
  sourceLineIds: string[];
  sourceText: string;
  reviewFields: ReceiptReviewField[];
};

export type ReceiptScanDiscount = {
  name: string | null;
  amount: number | null;
  sourceLineIds: string[];
  sourceText: string;
  reviewFields: ("name" | "amount")[];
};

export type ReceiptTotalsSourceLineIds = {
  subtotal: string[];
  tax: string[];
  service: string[];
  discount: string[];
  total: string[];
};

export type ReceiptTotalField =
  | "subtotal"
  | "tax"
  | "service"
  | "discount"
  | "total";

export type ReceiptScanResult = {
  ocrLines: ReceiptOcrLine[];
  transaction: ReceiptTransactionInfo;
  totals: ReceiptScanTotals;
  totalsReviewFields: ReceiptTotalField[];
  totalsSourceLineIds: ReceiptTotalsSourceLineIds;
  items: ReceiptScanItem[];
  fees: ReceiptScanFee[];
  discounts: ReceiptScanDiscount[];
  warnings: string[];
};

export type ReceiptScanDraft = {
  items: Array<ReceiptScanItem & { id: number }>;
  fees: Array<ReceiptScanFee & { id: number }>;
  ocrLines: ReceiptOcrLine[];
  transaction: ReceiptTransactionInfo;
  totals: ReceiptScanTotals;
  totalsReviewFields: ReceiptTotalField[];
  totalsSourceLineIds: ReceiptTotalsSourceLineIds;
  receiptTotal: number | null;
  discounts: ReceiptScanDiscount[];
  warnings: string[];
};

export const receiptScanDraftStorageKey = "splitly:scan-draft";
export const receiptScanDraftReadError = "__splitly_scan_draft_read_error__";
const receiptScanDraftChangeEvent = "splitly:scan-draft-change";

export function isSupportedReceiptImageType(
  mimeType: string,
): mimeType is (typeof supportedReceiptImageTypes)[number] {
  return supportedReceiptImageTypes.some((type) => type === mimeType);
}

export function parseReceiptScanResult(
  value: unknown,
): ReceiptScanResult | null {
  if (
    !isRecord(value) ||
    !Array.isArray(value.ocrLines) ||
    !Array.isArray(value.items) ||
    !Array.isArray(value.fees) ||
    !Array.isArray(value.discounts) ||
    !Array.isArray(value.warnings)
  ) {
    return null;
  }

  const ocrLines = parseOcrLineArray(value.ocrLines);
  const items = value.items.map(parseReceiptScanItem);
  const fees = value.fees.map(parseReceiptScanFee);
  const discounts = value.discounts.map(parseReceiptScanDiscount);
  const warnings = value.warnings.map(parseNonEmptyString);
  const transaction = parseTransaction(value.transaction);
  const totals = parseTotals(value.totals);
  const totalsReviewFields = parseTotalsReviewFields(value.totalsReviewFields);
  const totalsSourceLineIds = parseTotalsSourceLineIds(
    value.totalsSourceLineIds,
  );

  if (
    !ocrLines ||
    items.some((item) => item === null) ||
    fees.some((fee) => fee === null) ||
    discounts.some((discount) => discount === null) ||
    warnings.some((warning) => warning === null) ||
    !transaction ||
    !totals ||
    !totalsReviewFields ||
    !totalsSourceLineIds
  ) {
    return null;
  }

  const validItems = items.filter(
    (item): item is ReceiptScanItem => item !== null,
  );
  const validFees = fees.filter(
    (fee): fee is ReceiptScanFee => fee !== null,
  );
  const validDiscounts = discounts.filter(
    (discount): discount is ReceiptScanDiscount => discount !== null,
  );
  if (
    validItems.length !== items.length ||
    validFees.length !== fees.length ||
    validDiscounts.length !== discounts.length ||
    !validItems.length ||
    !hasUniqueOcrIdentifiers(ocrLines) ||
    !hasValidSourceReferences(
      ocrLines,
      validItems,
      validFees,
      validDiscounts,
      totals,
      totalsSourceLineIds,
    )
  ) {
    return null;
  }

  const parsedWarnings = warnings.filter(
    (warning): warning is string => warning !== null,
  );
  const reviewedItems = validItems.map((item) =>
    hasLineTotalMismatch(item)
      ? {
          ...item,
          reviewFields: Array.from(
            new Set<ReceiptReviewField>([
              ...item.reviewFields,
              "lineTotal",
            ]),
          ),
        }
      : item,
  );

  return {
    ocrLines,
    transaction,
    totals,
    totalsReviewFields,
    totalsSourceLineIds,
    items: reviewedItems,
    fees: validFees,
    discounts: validDiscounts,
    warnings: parsedWarnings,
  };
}

export function parseReceiptOcrLines(value: unknown): ReceiptOcrLine[] | null {
  if (!isRecord(value) || !Array.isArray(value.lines) || !value.lines.length) {
    return null;
  }
  const lines = parseOcrLineArray(value.lines);
  return lines && hasUniqueOcrIdentifiers(lines) ? lines : null;
}

function parseOcrLineArray(value: unknown[]): ReceiptOcrLine[] | null {
  const lines = value.map(parseOcrLine);
  if (lines.some((line) => line === null)) return null;
  return lines.filter((line): line is ReceiptOcrLine => line !== null);
}

function parseOcrLine(value: unknown): ReceiptOcrLine | null {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    typeof value.text !== "string" ||
    !value.text.trim() ||
    !isOneOf(value.section, [
      "header",
      "items",
      "totals",
      "footer",
      "unknown",
    ]) ||
    (value.readingOrder !== null &&
      !isPositiveInteger(value.readingOrder)) ||
    !isNullableNonEmptyString(value.rowGroupId) ||
    !isValidBoundingBox(value.bbox) ||
    !Array.isArray(value.cells)
  ) {
    return null;
  }

  const cells = value.cells.map(parseOcrCell);
  if (cells.some((cell) => cell === null)) return null;
  return {
    id: value.id.trim(),
    text: value.text.trim(),
    bbox: value.bbox,
    section: value.section,
    readingOrder: value.readingOrder,
    rowGroupId: value.rowGroupId,
    cells: cells.filter((cell): cell is ReceiptOcrCell => cell !== null),
  };
}

function parseOcrCell(value: unknown): ReceiptOcrCell | null {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    typeof value.text !== "string" ||
    !value.text.trim() ||
    !isValidBoundingBox(value.bbox) ||
    !isOneOf(value.role, [
      "description",
      "quantity",
      "unitPrice",
      "lineTotal",
      "summaryLabel",
      "summaryAmount",
      "other",
      "unknown",
    ])
  ) {
    return null;
  }
  return {
    id: value.id.trim(),
    text: value.text.trim(),
    bbox: value.bbox,
    role: value.role,
  };
}

function isValidBoundingBox(
  value: unknown,
): value is ReceiptBoundingBox | null {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  const { x0, y0, x1, y1 } = value;
  return (
    isCoordinate(x0) &&
    isCoordinate(y0) &&
    isCoordinate(x1) &&
    isCoordinate(y1) &&
    x0 < x1 &&
    y0 < y1
  );
}

function isCoordinate(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 1000
  );
}

function hasUniqueOcrIdentifiers(lines: ReceiptOcrLine[]): boolean {
  const lineIds = new Set<string>();
  const cellIds = new Set<string>();
  let lastReadingOrder = 0;
  for (const line of lines) {
    if (lineIds.has(line.id)) return false;
    lineIds.add(line.id);
    if (line.readingOrder !== null) {
      if (line.readingOrder <= lastReadingOrder) return false;
      lastReadingOrder = line.readingOrder;
    }
    for (const cell of line.cells) {
      if (cellIds.has(cell.id)) return false;
      cellIds.add(cell.id);
    }
  }
  return true;
}

function parseReceiptScanItem(value: unknown): ReceiptScanItem | null {
  if (
    !isRecord(value) ||
    !isNullableNonEmptyString(value.name) ||
    !isNullablePositiveInteger(value.quantity) ||
    !isNullableNonNegativeInteger(value.unitPrice) ||
    !isNullableNonNegativeInteger(value.lineTotal) ||
    !isNonEmptyString(value.sourceText) ||
    !isNullableNonEmptyString(value.footerSourceReason)
  ) {
    return null;
  }

  const sourceLineIds = parseSourceLineIds(value.sourceLineIds, true);
  const sourceCellIds = parseSourceLineIds(value.sourceCellIds, false);
  if (!sourceLineIds || !sourceCellIds) return null;

  const reviewFields = parseReviewFields(value.reviewFields, [
    "name",
    "quantity",
    "unitPrice",
    "lineTotal",
  ]);
  if (
    !reviewFields ||
    (value.name === null && !reviewFields.includes("name")) ||
    (value.quantity === null && !reviewFields.includes("quantity")) ||
    (value.unitPrice === null && !reviewFields.includes("unitPrice")) ||
    (value.lineTotal === null && !reviewFields.includes("lineTotal"))
  ) {
    return null;
  }

  return {
    name: value.name,
    quantity: value.quantity,
    unitPrice: value.unitPrice,
    lineTotal: value.lineTotal,
    sourceLineIds,
    sourceCellIds,
    footerSourceReason: value.footerSourceReason,
    sourceText: value.sourceText.trim(),
    reviewFields,
  };
}

function parseReceiptScanFee(value: unknown): ReceiptScanFee | null {
  if (
    !isRecord(value) ||
    !isNullableNonEmptyString(value.name) ||
    !isNullableNonNegativeInteger(value.amount) ||
    (value.includedInTotal !== null &&
      typeof value.includedInTotal !== "boolean") ||
    !isOneOf(value.category, [
      "tax",
      "service",
      "administrative",
      "other",
    ]) ||
    !isNonEmptyString(value.sourceText)
  ) {
    return null;
  }

  const sourceLineIds = parseSourceLineIds(value.sourceLineIds, true);
  if (!sourceLineIds) return null;

  const reviewFields = parseReviewFields(value.reviewFields, [
    "feeName",
    "feeAmount",
    "includedInTotal",
  ]);
  if (
    !reviewFields ||
    (value.name === null && !reviewFields.includes("feeName")) ||
    (value.amount === null && !reviewFields.includes("feeAmount")) ||
    (value.includedInTotal === null &&
      !reviewFields.includes("includedInTotal"))
  ) {
    return null;
  }

  return {
    name: value.name,
    amount: value.amount,
    includedInTotal: value.includedInTotal,
    category: value.category,
    sourceLineIds,
    sourceText: value.sourceText.trim(),
    reviewFields,
  };
}

function parseReceiptScanDiscount(value: unknown): ReceiptScanDiscount | null {
  if (
    !isRecord(value) ||
    !isNullableNonEmptyString(value.name) ||
    !isNullableNonNegativeInteger(value.amount) ||
    !isNonEmptyString(value.sourceText)
  ) {
    return null;
  }

  const sourceLineIds = parseSourceLineIds(value.sourceLineIds, true);
  if (!sourceLineIds) return null;

  const reviewFields = parseReviewFields(value.reviewFields, ["name", "amount"]);
  if (
    !reviewFields ||
    (value.name === null && !reviewFields.includes("name")) ||
    (value.amount === null && !reviewFields.includes("amount"))
  ) {
    return null;
  }

  return {
    name: value.name,
    amount: value.amount,
    sourceLineIds,
    sourceText: value.sourceText.trim(),
    reviewFields,
  };
}

function parseSourceLineIds(
  value: unknown,
  requireAtLeastOne: boolean,
): string[] | null {
  if (
    !Array.isArray(value) ||
    (requireAtLeastOne && value.length === 0) ||
    !value.every(isNonEmptyString)
  ) {
    return null;
  }
  const ids = value.map((id) => id.trim());
  return new Set(ids).size === ids.length ? ids : null;
}

function parseTotalsSourceLineIds(
  value: unknown,
): ReceiptTotalsSourceLineIds | null {
  if (!isRecord(value)) return null;
  const fields = ["subtotal", "tax", "service", "discount", "total"] as const;
  const sources: ReceiptTotalsSourceLineIds = {
    subtotal: [],
    tax: [],
    service: [],
    discount: [],
    total: [],
  };
  for (const field of fields) {
    const ids = parseSourceLineIds(value[field], false);
    if (!ids) return null;
    sources[field] = ids;
  }
  return sources;
}

function parseTotalsReviewFields(value: unknown): ReceiptTotalField[] | null {
  if (!Array.isArray(value)) return null;
  const fields: ReceiptTotalField[] = [];
  for (const field of value) {
    if (
      !isOneOf(field, [
        "subtotal",
        "tax",
        "service",
        "discount",
        "total",
      ]) ||
      fields.includes(field)
    ) {
      return null;
    }
    fields.push(field);
  }
  return fields;
}

function hasValidSourceReferences(
  lines: ReceiptOcrLine[],
  items: ReceiptScanItem[],
  fees: ReceiptScanFee[],
  discounts: ReceiptScanDiscount[],
  totals: ReceiptScanTotals,
  totalsSourceLineIds: ReceiptTotalsSourceLineIds,
): boolean {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const cellToLineId = new Map<string, string>();
  const cellById = new Map<string, ReceiptOcrCell>();
  for (const line of lines) {
    for (const cell of line.cells) {
      cellToLineId.set(cell.id, line.id);
      cellById.set(cell.id, cell);
    }
  }

  const itemReferencesValid = items.every((item) => {
    if (!areKnownLineIds(item.sourceLineIds, lineById)) return false;
    if (
      item.sourceLineIds.some((id) => {
        const section = lineById.get(id)?.section;
        return (
          section === "header" ||
          section === "totals" ||
          (section === "footer" && !item.footerSourceReason?.trim())
        );
      })
    ) {
      return false;
    }
    if (
      item.sourceCellIds.some(
        (id) => {
          const lineId = cellToLineId.get(id);
          const role = cellById.get(id)?.role;
          return (
            !lineId ||
            !item.sourceLineIds.includes(lineId) ||
            role === "summaryLabel" ||
            role === "summaryAmount"
          );
        },
      )
    ) {
      return false;
    }
    return true;
  });
  if (!itemReferencesValid) return false;

  if (
    !fees.every((fee) => areKnownLineIds(fee.sourceLineIds, lineById)) ||
    !discounts.every((discount) =>
      areKnownLineIds(discount.sourceLineIds, lineById),
    )
  ) {
    return false;
  }

  const totalFields = [
    "subtotal",
    "tax",
    "service",
    "discount",
    "total",
  ] as const;
  return totalFields.every((field) => {
    const ids = totalsSourceLineIds[field];
    return (
      (totals[field] === null || ids.length > 0) &&
      areKnownLineIds(ids, lineById)
    );
  });
}

function areKnownLineIds(
  ids: string[],
  lineById: Map<string, ReceiptOcrLine>,
): boolean {
  return ids.every((id) => lineById.has(id));
}

function hasLineTotalMismatch(item: ReceiptScanItem): boolean {
  if (
    item.quantity === null ||
    item.unitPrice === null ||
    item.lineTotal === null
  ) {
    return false;
  }
  const calculatedLineTotal = item.quantity * item.unitPrice;
  return (
    !Number.isSafeInteger(calculatedLineTotal) ||
    calculatedLineTotal !== item.lineTotal
  );
}

function parseTransaction(value: unknown): ReceiptTransactionInfo | null {
  if (!isRecord(value)) return null;
  if (
    !isNullableNonEmptyString(value.storeName) ||
    !isNullableNonEmptyString(value.date) ||
    !isNullableNonEmptyString(value.time) ||
    !isNullableNonEmptyString(value.cashier) ||
    !isNullableNonEmptyString(value.transactionNumber) ||
    !isNullableNonEmptyString(value.paymentMethod)
  ) {
    return null;
  }
  return {
    storeName: value.storeName,
    date: value.date,
    time: value.time,
    cashier: value.cashier,
    transactionNumber: value.transactionNumber,
    paymentMethod: value.paymentMethod,
  };
}

function parseTotals(value: unknown): ReceiptScanTotals | null {
  if (!isRecord(value)) return null;
  if (
    !isNullableNonNegativeInteger(value.subtotal) ||
    !isNullableNonNegativeInteger(value.tax) ||
    !isNullableNonNegativeInteger(value.service) ||
    !isNullableNonNegativeInteger(value.discount) ||
    !isNullableNonNegativeInteger(value.total)
  ) {
    return null;
  }
  return {
    subtotal: value.subtotal,
    tax: value.tax,
    service: value.service,
    discount: value.discount,
    total: value.total,
  };
}

function parseReviewFields<const T extends readonly ReceiptReviewField[]>(
  value: unknown,
  allowed: T,
): T[number][] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((field) => isOneOf(field, allowed))) return null;
  return value as T[number][];
}

export function parseReceiptScanDraftSnapshot(
  snapshot: string | null,
): { draft: ReceiptScanDraft | null; error: string | null } {
  if (snapshot === null || snapshot === "") {
    return { draft: null, error: null };
  }
  if (snapshot === receiptScanDraftReadError) {
    return {
      draft: null,
      error: "Hasil identifikasi struk belum bisa dimuat. Coba muat ulang.",
    };
  }

  try {
    const parsed: unknown = JSON.parse(snapshot);
    if (!isRecord(parsed)) return invalidScanDraft();

    const result = parseReceiptScanResult(parsed);
    const parsedItems = Array.isArray(parsed.items)
      ? parsed.items.map(parseReceiptScanDraftItem)
      : [];
    const parsedFees = Array.isArray(parsed.fees)
      ? parsed.fees.map(parseReceiptScanDraftFee)
      : [];
    const validParsedItems = parsedItems.filter(
      (item): item is ReceiptScanItem & { id: number } => item !== null,
    );
    const validParsedFees = parsedFees.filter(
      (fee): fee is ReceiptScanFee & { id: number } => fee !== null,
    );
    const receiptTotal = parsed.receiptTotal;

    if (
      !result ||
      validParsedItems.length !== parsedItems.length ||
      validParsedFees.length !== parsedFees.length ||
      !isNullableNonNegativeInteger(receiptTotal)
    ) {
      return invalidScanDraft();
    }

    return {
      draft: {
        ...result,
        items: validParsedItems.map((item, index) => ({
          ...result.items[index],
          id: item.id,
        })),
        fees: validParsedFees,
        receiptTotal,
      },
      error: null,
    };
  } catch {
    return invalidScanDraft();
  }
}

export function subscribeToReceiptScanDraftStore(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(receiptScanDraftChangeEvent, callback);
  return () =>
    window.removeEventListener(receiptScanDraftChangeEvent, callback);
}

export function getReceiptScanDraftSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return sessionStorage.getItem(receiptScanDraftStorageKey) ?? "";
  } catch {
    return receiptScanDraftReadError;
  }
}

export function getServerReceiptScanDraftSnapshot(): null {
  return null;
}

export function setReceiptScanDraft(draft: ReceiptScanDraft | null): void {
  if (typeof window === "undefined") {
    throw new Error("Receipt scan draft storage is unavailable.");
  }
  if (draft === null) {
    sessionStorage.removeItem(receiptScanDraftStorageKey);
  } else {
    sessionStorage.setItem(receiptScanDraftStorageKey, JSON.stringify(draft));
  }
  window.dispatchEvent(new Event(receiptScanDraftChangeEvent));
}

function parseReceiptScanDraftItem(
  value: unknown,
): (ReceiptScanItem & { id: number }) | null {
  if (!isRecord(value) || !isPositiveInteger(value.id)) return null;
  const item = parseReceiptScanItem(value);
  return item ? { ...item, id: value.id } : null;
}

function parseReceiptScanDraftFee(
  value: unknown,
): (ReceiptScanFee & { id: number }) | null {
  if (!isRecord(value) || !isPositiveInteger(value.id)) return null;
  const fee = parseReceiptScanFee(value);
  return fee ? { ...fee, id: value.id } : null;
}

function invalidScanDraft(): {
  draft: null;
  error: string;
} {
  return {
    draft: null,
    error: "Hasil identifikasi struk tidak valid. Proses foto kembali.",
  };
}

function parseNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && Boolean(value.trim());
}

function isNullableNonEmptyString(
  value: unknown,
): value is string | null {
  return value === null || (typeof value === "string" && Boolean(value.trim()));
}

function isNullableNonNegativeInteger(
  value: unknown,
): value is number | null {
  return value === null || isNonNegativeInteger(value);
}

function isNullablePositiveInteger(value: unknown): value is number | null {
  return value === null || isPositiveInteger(value);
}

function isPositiveInteger(value: unknown): value is number {
  return isNonNegativeInteger(value) && value > 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function isOneOf<const T extends readonly string[]>(
  value: unknown,
  options: T,
): value is T[number] {
  return typeof value === "string" && options.some((option) => option === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
