export type BillItem = {
  id: number;
  name: string;
  price: number | null;
  quantity: number;
  totalPrice?: number | null;
  priceMode?: "unit" | "total";
};

export type AdditionalFee = {
  id: number;
  name: string;
  amount: number;
  includedInTotal: boolean;
};

export type ItemAllocation = {
  quantity: number | null;
  input: string;
};

export type BillParticipant = {
  id: number;
  name: string;
  allocations: Record<string, ItemAllocation>;
};

export type SavedBill = {
  historyId?: string;
  splitName?: string;
  items: BillItem[];
  fees: AdditionalFee[];
  participants: BillParticipant[];
  itemsSubtotal: number;
  additionalFeesTotal: number;
  calculatedTotal: number;
  receiptTotal: number | null;
  roundingAdjustment: number;
  total: number;
  finalized: boolean;
};

export type BillTotals = {
  itemsSubtotal: number;
  additionalFeesTotal: number;
  calculatedTotal: number;
  roundingAdjustment: number;
  total: number;
};

export const billStorageKey = "splitly:bill";
export const pendingSplitNameStorageKey = "splitly:pending-name";
export const billStorageReadError = "__splitly_storage_read_error__";
export const pendingSplitNameReadError = "__splitly_pending_name_read_error__";
const pendingSplitNameChangeEvent = "splitly:pending-name-change";

const rupiahNumberFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

export function formatRupiah(value: number): string {
  return `Rp${rupiahNumberFormatter.format(value)}`;
}

export function formatSignedRupiah(value: number): string {
  if (value === 0) return formatRupiah(0);
  return `${value < 0 ? "-" : "+"}${formatRupiah(Math.abs(value))}`;
}

export function calculateBillTotals(
  items: BillItem[],
  fees: AdditionalFee[],
  receiptTotal: number | null = null,
): BillTotals {
  const itemsSubtotal = items.reduce(
    (total, item) => total + getBillItemTotal(item),
    0,
  );
  const additionalFeesTotal = fees.reduce(
    (total, fee) =>
      total + (fee.includedInTotal ? 0 : fee.amount),
    0,
  );

  const calculatedTotal = itemsSubtotal + additionalFeesTotal;
  const total = receiptTotal ?? calculatedTotal;

  return {
    itemsSubtotal,
    additionalFeesTotal,
    calculatedTotal,
    roundingAdjustment: total - calculatedTotal,
    total,
  };
}

export function getBillItemTotal(item: BillItem): number {
  return item.totalPrice ?? (item.price ?? 0) * item.quantity;
}

export function calculateItemPriceShares(
  item: BillItem,
  participantQuantities: number[],
): number[] {
  const totalPrice = getBillItemTotal(item);
  const allocatedQuantity = participantQuantities.reduce(
    (total, quantity) => total + quantity,
    0,
  );
  const denominator = Math.max(item.quantity, allocatedQuantity);
  const unallocatedQuantity = denominator - allocatedQuantity;
  const quantities = [...participantQuantities, unallocatedQuantity];
  const divisor = BigInt(denominator);
  const total = BigInt(totalPrice);
  const zero = BigInt(0);
  const one = BigInt(1);
  const shares = quantities.map((quantity) => {
    const weightedPrice = total * BigInt(quantity);
    return {
      amount: weightedPrice / divisor,
      remainder: weightedPrice % divisor,
    };
  });
  const remaining = Number(
    total - shares.reduce((sum, share) => sum + share.amount, zero),
  );
  const remainderOrder = shares
    .map((share, index) => ({ index, remainder: share.remainder }))
    .sort((left, right) =>
      left.remainder === right.remainder
        ? left.index - right.index
        : left.remainder > right.remainder
          ? -1
          : 1,
    );

  for (let index = 0; index < remaining; index += 1) {
    shares[remainderOrder[index].index].amount += one;
  }

  return shares.slice(0, participantQuantities.length).map((share) =>
    Number(share.amount),
  );
}

export function calculateParticipantItemsSubtotal(
  items: BillItem[],
  participants: BillParticipant[],
  participantIndex: number,
): number {
  return items.reduce((total, item) => {
    const quantities = participants.map(
      (participant) =>
        participant.allocations[String(item.id)]?.quantity ?? 0,
    );
    const shares = calculateItemPriceShares(item, quantities);
    return total + (shares[participantIndex] ?? 0);
  }, 0);
}

export function calculateSharedFeeShares(
  fees: AdditionalFee[],
  participantCount: number,
): number[] {
  if (participantCount === 0) return [];

  const sharedTotal = fees.reduce(
    (total, fee) => total + (fee.includedInTotal ? 0 : fee.amount),
    0,
  );
  const baseShare = Math.floor(sharedTotal / participantCount);
  const remainder = sharedTotal % participantCount;
  return Array.from({ length: participantCount }, (_, index) =>
    baseShare + (index < remainder ? 1 : 0),
  );
}

export function calculateRoundingAdjustmentShares(
  roundingAdjustment: number,
  participantCount: number,
): number[] {
  if (participantCount === 0) return [];

  const sign = Math.sign(roundingAdjustment);
  const absoluteAdjustment = Math.abs(roundingAdjustment);
  const baseShare = Math.floor(absoluteAdjustment / participantCount);
  const remainder = absoluteAdjustment % participantCount;

  return Array.from({ length: participantCount }, (_, index) =>
    sign * (baseShare + (index < remainder ? 1 : 0)),
  );
}

export function subscribeToBillStore(callback: () => void) {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === billStorageKey || event.key === null) callback();
  };
  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}

export function getBillStoreSnapshot(): string | null {
  if (typeof window === "undefined") return null;

  try {
    return sessionStorage.getItem(billStorageKey) ?? "";
  } catch {
    return billStorageReadError;
  }
}

export function getServerBillStoreSnapshot(): null {
  return null;
}

export function subscribeToPendingSplitNameStore(callback: () => void) {
  if (typeof window === "undefined") return () => {};

  window.addEventListener(pendingSplitNameChangeEvent, callback);
  return () =>
    window.removeEventListener(pendingSplitNameChangeEvent, callback);
}

export function getPendingSplitNameSnapshot(): string | null {
  if (typeof window === "undefined") return null;

  try {
    return sessionStorage.getItem(pendingSplitNameStorageKey) ?? "";
  } catch {
    return pendingSplitNameReadError;
  }
}

export function getServerPendingSplitNameSnapshot(): null {
  return null;
}

export function setPendingSplitName(value: string | null): void {
  if (typeof window === "undefined") {
    throw new Error("Pending Split Bill name storage is unavailable.");
  }

  if (value === null) {
    sessionStorage.removeItem(pendingSplitNameStorageKey);
  } else {
    sessionStorage.setItem(pendingSplitNameStorageKey, value);
  }
  window.dispatchEvent(new Event(pendingSplitNameChangeEvent));
}

export function parseBillSnapshot(snapshot: string | null): {
  bill: SavedBill | null;
  error: string | null;
} {
  if (snapshot === null || snapshot === "") {
    return { bill: null, error: null };
  }
  if (snapshot === billStorageReadError) {
    return {
      bill: null,
      error: "Tagihan belum bisa dibuka. Silakan coba lagi.",
    };
  }

  try {
    const parsed: unknown = JSON.parse(snapshot);
    if (!isRecord(parsed) || !Array.isArray(parsed.items) || parsed.items.length === 0) {
      return invalidBillSnapshot();
    }

    const items: BillItem[] = [];
    for (const candidate of parsed.items) {
      const item = parseBillItem(candidate);
      if (!item) return invalidBillSnapshot();
      items.push(item);
    }

    const fees: AdditionalFee[] = [];
    if (parsed.fees !== undefined) {
      if (!Array.isArray(parsed.fees)) return invalidBillSnapshot();
      for (const candidate of parsed.fees) {
        const fee = parseAdditionalFee(candidate);
        if (!fee) return invalidBillSnapshot();
        fees.push(fee);
      }
    }

    const participants: BillParticipant[] = [];
    if (parsed.participants !== undefined) {
      if (!Array.isArray(parsed.participants)) return invalidBillSnapshot();
      for (const candidate of parsed.participants) {
        const participant = parseParticipant(candidate);
        if (!participant) return invalidBillSnapshot();
        participants.push(participant);
      }
    }

    const receiptTotalValue = parsed.receiptTotal ?? null;
    if (
      parsed.historyId !== undefined &&
      (typeof parsed.historyId !== "string" || !parsed.historyId.trim())
    ) {
      return invalidBillSnapshot();
    }
    if (
      parsed.splitName !== undefined &&
      typeof parsed.splitName !== "string"
    ) {
      return invalidBillSnapshot();
    }
    if (
      receiptTotalValue !== null &&
      (typeof receiptTotalValue !== "number" ||
        !Number.isSafeInteger(receiptTotalValue) ||
        receiptTotalValue < 0)
    ) {
      return invalidBillSnapshot();
    }

    const receiptTotal =
      typeof receiptTotalValue === "number" ? receiptTotalValue : null;
    const totals = calculateBillTotals(items, fees, receiptTotal);
    if (!Number.isSafeInteger(totals.total)) return invalidBillSnapshot();

    return {
      bill: {
        ...(typeof parsed.historyId === "string"
          ? { historyId: parsed.historyId }
          : {}),
        ...(typeof parsed.splitName === "string"
          ? { splitName: parsed.splitName }
          : {}),
        items,
        fees,
        participants,
        receiptTotal,
        ...totals,
        finalized: parsed.finalized === true,
      },
      error: null,
    };
  } catch {
    return {
      bill: null,
      error: "Tagihan belum bisa dibuka. Silakan coba lagi.",
    };
  }
}

function invalidBillSnapshot() {
  return {
    bill: null,
    error: "Data tagihan tidak cocok. Periksa kembali daftar pesanan.",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseBillItem(value: unknown): BillItem | null {
  if (!isRecord(value)) return null;

  if (
    typeof value.id !== "number" ||
    !Number.isSafeInteger(value.id) ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.quantity !== "number" ||
    !Number.isSafeInteger(value.quantity) ||
    value.quantity <= 0
  ) {
    return null;
  }

  const price =
    value.price === null
      ? null
      : typeof value.price === "number" &&
          Number.isSafeInteger(value.price) &&
          value.price >= 0
        ? value.price
        : undefined;
  const totalPrice =
    value.totalPrice === undefined || value.totalPrice === null
      ? null
      : typeof value.totalPrice === "number" &&
          Number.isSafeInteger(value.totalPrice) &&
          value.totalPrice >= 0
        ? value.totalPrice
        : undefined;
  const priceMode =
    value.priceMode === undefined ? "unit" : value.priceMode;
  if (
    price === undefined ||
    totalPrice === undefined ||
    (priceMode !== "unit" && priceMode !== "total") ||
    (price === null && totalPrice === null) ||
    (priceMode === "unit" && price === null) ||
    (priceMode === "total" && totalPrice === null) ||
    (price !== null &&
      totalPrice !== null &&
      (price * value.quantity !== totalPrice ||
        !Number.isSafeInteger(price * value.quantity))) ||
    (totalPrice === null &&
      price !== null &&
      !Number.isSafeInteger(price * value.quantity))
  ) {
    return null;
  }

  return {
    id: value.id,
    name: value.name,
    price,
    quantity: value.quantity,
    totalPrice,
    priceMode,
  };
}

function parseAdditionalFee(value: unknown): AdditionalFee | null {
  if (!isRecord(value)) return null;

  if (
    typeof value.id !== "number" ||
    !Number.isSafeInteger(value.id) ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.amount !== "number" ||
    !Number.isSafeInteger(value.amount) ||
    value.amount < 0 ||
    (value.includedInTotal !== undefined &&
      typeof value.includedInTotal !== "boolean")
  ) {
    return null;
  }

  return {
    id: value.id,
    name: value.name,
    amount: value.amount,
    includedInTotal: value.includedInTotal === true,
  };
}

function parseParticipant(value: unknown): BillParticipant | null {
  if (!isRecord(value) || !isRecord(value.allocations)) return null;
  if (
    typeof value.id !== "number" ||
    !Number.isSafeInteger(value.id) ||
    typeof value.name !== "string"
  ) {
    return null;
  }

  const allocations: Record<string, ItemAllocation> = {};
  for (const [itemId, candidate] of Object.entries(value.allocations)) {
    if (!isRecord(candidate)) return null;
    const quantity = candidate.quantity;
    if (
      (quantity !== null &&
        (typeof quantity !== "number" ||
          !Number.isSafeInteger(quantity) ||
          quantity <= 0)) ||
      typeof candidate.input !== "string"
    ) {
      return null;
    }
    allocations[itemId] = {
      quantity: typeof quantity === "number" ? quantity : null,
      input: candidate.input,
    };
  }

  return { id: value.id, name: value.name, allocations };
}
