import {
  calculateItemPriceShares,
  calculateParticipantItemsSubtotal,
  calculateRoundingAdjustmentShares,
  calculateSharedFeeShares,
  getBillItemTotal,
  type BillParticipant,
  type SavedBill,
} from "./bill";

export type BillHistoryItem = {
  id: number;
  name: string;
  quantity: number;
  unitPrice: number | null;
  total: number;
};

export type BillHistoryFee = {
  id: number;
  name: string;
  amount: number;
  includedInTotal: boolean;
};

export type BillHistoryParticipant = {
  id: number;
  name: string;
  items: BillHistoryItem[];
  itemsSubtotal: number;
  additionalFeeShare: number;
  roundingAdjustment: number;
  total: number;
};

export type ParticipantBreakdown = {
  participant: BillParticipant;
  items: BillHistoryItem[];
  itemsSubtotal: number;
  additionalFeeShare: number;
  roundingAdjustment: number;
  total: number;
};

export type BillResultSummary = {
  splitName: string;
  total: number;
  participantCount: number;
  additionalFeesTotal: number;
  items: BillHistoryItem[];
  fees: BillHistoryFee[];
  roundingAdjustment: number;
  participants: BillHistoryParticipant[];
};

export type BillHistoryEntry = BillResultSummary & {
  id: string;
  completedAt: string;
};

export const historyStorageKey = "splitly:history";
const historyStorageReadError = "__splitly_history_read_error__";

export function getParticipantBreakdowns(
  bill: SavedBill,
): ParticipantBreakdown[] {
  const feeShares = calculateSharedFeeShares(
    bill.fees,
    bill.participants.length,
  );
  const roundingShares = calculateRoundingAdjustmentShares(
    bill.roundingAdjustment,
    bill.participants.length,
  );

  return bill.participants.map((participant, index) => {
    const items = bill.items.flatMap((item) => {
      const quantity =
        participant.allocations[String(item.id)]?.quantity;
      const participantQuantities = bill.participants.map(
        (candidate) =>
          candidate.allocations[String(item.id)]?.quantity ?? 0,
      );
      const total = calculateItemPriceShares(
        item,
        participantQuantities,
      )[index];
      return quantity
        ? [
            {
              id: item.id,
              name: item.name,
              quantity,
              unitPrice: item.price,
              total,
            },
          ]
        : [];
    });
    const itemsSubtotal = calculateParticipantItemsSubtotal(
      bill.items,
      bill.participants,
      index,
    );
    const additionalFeeShare = feeShares[index] ?? 0;
    const roundingAdjustment = roundingShares[index] ?? 0;

    return {
      participant,
      items,
      itemsSubtotal,
      additionalFeeShare,
      roundingAdjustment,
      total: itemsSubtotal + additionalFeeShare + roundingAdjustment,
    };
  });
}

export function getBillResultSummary(bill: SavedBill): BillResultSummary {
  const participants = getParticipantBreakdowns(bill).map((person) => ({
    id: person.participant.id,
    name: person.participant.name,
    items: person.items,
    itemsSubtotal: person.itemsSubtotal,
    additionalFeeShare: person.additionalFeeShare,
    roundingAdjustment: person.roundingAdjustment,
    total: person.total,
  }));

  return {
    splitName: bill.splitName?.trim() || "Split Bill",
    total: bill.total,
    participantCount: participants.length,
    additionalFeesTotal: bill.additionalFeesTotal,
    items: bill.items.map((item) => ({
      id: item.id,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.price,
      total: getBillItemTotal(item),
    })),
    fees: bill.fees.map((fee) => ({
      id: fee.id,
      name: fee.name,
      amount: fee.amount,
      includedInTotal: fee.includedInTotal,
    })),
    roundingAdjustment: bill.roundingAdjustment,
    participants,
  };
}

export function createBillHistoryEntry(
  bill: SavedBill,
  id: string,
  completedAt: string,
): BillHistoryEntry {
  return {
    id,
    completedAt,
    ...getBillResultSummary(bill),
  };
}

export function subscribeToHistoryStore(callback: () => void) {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === historyStorageKey || event.key === null) callback();
  };
  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}

export function getHistoryStoreSnapshot(): string | null {
  if (typeof window === "undefined") return null;

  try {
    return localStorage.getItem(historyStorageKey) ?? "";
  } catch {
    return historyStorageReadError;
  }
}

export function getServerHistoryStoreSnapshot(): null {
  return null;
}

export function parseHistorySnapshot(snapshot: string | null): {
  entries: BillHistoryEntry[];
  error: string | null;
} {
  if (snapshot === null || snapshot === "") {
    return { entries: [], error: null };
  }
  if (snapshot === historyStorageReadError) {
    return {
      entries: [],
      error: "Riwayat belum bisa dibuka. Silakan coba lagi.",
    };
  }

  try {
    const parsed: unknown = JSON.parse(snapshot);
    if (!Array.isArray(parsed)) {
      return invalidHistorySnapshot();
    }
    const migratedEntries = parsed.map(migrateHistoryEntry);
    if (!migratedEntries.every(isHistoryEntry)) {
      return invalidHistorySnapshot();
    }
    return { entries: migratedEntries, error: null };
  } catch {
    return {
      entries: [],
      error: "Riwayat belum bisa dibuka. Silakan coba lagi.",
    };
  }
}

export function saveHistoryEntry(entry: BillHistoryEntry): void {
  const parsed = parseHistorySnapshot(localStorage.getItem(historyStorageKey));
  if (parsed.error) throw new Error(parsed.error);

  const updatedEntries = [
    entry,
    ...parsed.entries.filter((savedEntry) => savedEntry.id !== entry.id),
  ];
  localStorage.setItem(historyStorageKey, JSON.stringify(updatedEntries));
}

function invalidHistorySnapshot() {
  return {
    entries: [],
    error: "Data Riwayat tidak cocok. Silakan coba lagi.",
  };
}

function migrateHistoryEntry(entry: unknown): unknown {
  if (!isRecord(entry)) return entry;
  const migrated: Record<string, unknown> = { ...entry };

  if (migrated.splitName === undefined) {
    migrated.splitName = "Split Bill";
  }

  if (!Array.isArray(migrated.items)) {
    const itemsById = new Map<number, BillHistoryItem>();
    if (Array.isArray(migrated.participants)) {
      for (const participant of migrated.participants) {
        if (!isRecord(participant) || !Array.isArray(participant.items)) {
          continue;
        }
        for (const item of participant.items) {
          if (!isHistoryItem(item)) continue;
          const previousItem = itemsById.get(item.id);
          itemsById.set(
            item.id,
            previousItem
              ? {
                  ...previousItem,
                  quantity: previousItem.quantity + item.quantity,
                  total: previousItem.total + item.total,
                }
              : { ...item },
          );
        }
      }
    }
    migrated.items = Array.from(itemsById.values());
  }

  if (!Array.isArray(migrated.fees)) {
    const amount = migrated.additionalFeesTotal;
    migrated.fees =
      isNonNegativeInteger(amount) && amount > 0
        ? [
            {
              id: 0,
              name: "Biaya tambahan",
              amount,
              includedInTotal: false,
            },
          ]
        : [];
  }

  if (migrated.roundingAdjustment === undefined) {
    migrated.roundingAdjustment = Array.isArray(migrated.participants)
      ? migrated.participants.reduce((total, participant) => {
          if (
            isRecord(participant) &&
            isSafeInteger(participant.roundingAdjustment)
          ) {
            return total + participant.roundingAdjustment;
          }
          return Number.NaN;
        }, 0)
      : Number.NaN;
  }

  return migrated;
}

function isHistoryEntry(value: unknown): value is BillHistoryEntry {
  if (!isRecord(value) || !Array.isArray(value.participants)) return false;
  if (
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.completedAt !== "string" ||
    !Number.isFinite(Date.parse(value.completedAt)) ||
    typeof value.splitName !== "string" ||
    !value.splitName.trim() ||
    !isNonNegativeInteger(value.total) ||
    !isNonNegativeInteger(value.participantCount) ||
    value.participantCount !== value.participants.length ||
    !isNonNegativeInteger(value.additionalFeesTotal) ||
    !isSafeInteger(value.roundingAdjustment) ||
    !Array.isArray(value.items) ||
    !value.items.every(isHistoryItem) ||
    !Array.isArray(value.fees) ||
    !value.fees.every(isHistoryFee) ||
    !value.participants.every(isHistoryParticipant)
  ) {
    return false;
  }

  const additionalFeesTotal = value.fees.reduce(
    (total, fee) =>
      total + (fee.includedInTotal ? 0 : fee.amount),
    0,
  );
  const roundingTotal = value.participants.reduce(
    (total, participant) => total + participant.roundingAdjustment,
    0,
  );
  return (
    value.participants.reduce(
      (total, participant) => total + participant.total,
      0,
    ) === value.total &&
    additionalFeesTotal === value.additionalFeesTotal &&
    roundingTotal === value.roundingAdjustment
  );
}

function isHistoryFee(value: unknown): value is BillHistoryFee {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isSafeInteger(value.id) &&
    typeof value.name === "string" &&
    Boolean(value.name.trim()) &&
    isNonNegativeInteger(value.amount) &&
    typeof value.includedInTotal === "boolean"
  );
}

function isHistoryParticipant(value: unknown): value is BillHistoryParticipant {
  if (!isRecord(value) || !Array.isArray(value.items)) return false;
  if (
    typeof value.id !== "number" ||
    !Number.isSafeInteger(value.id) ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    !isNonNegativeInteger(value.itemsSubtotal) ||
    !isNonNegativeInteger(value.additionalFeeShare) ||
    typeof value.roundingAdjustment !== "number" ||
    !Number.isSafeInteger(value.roundingAdjustment) ||
    !isSafeInteger(value.total) ||
    !value.items.every(isHistoryItem)
  ) {
    return false;
  }

  const itemsTotal = value.items.reduce(
    (total, item) => total + item.total,
    0,
  );
  return (
    itemsTotal === value.itemsSubtotal &&
    value.itemsSubtotal +
      value.additionalFeeShare +
      value.roundingAdjustment ===
      value.total
  );
}

function isHistoryItem(value: unknown): value is BillHistoryItem {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isSafeInteger(value.id) &&
    typeof value.name === "string" &&
    Boolean(value.name.trim()) &&
    isNonNegativeInteger(value.quantity) &&
    value.quantity > 0 &&
    (value.unitPrice === null || isNonNegativeInteger(value.unitPrice)) &&
    isNonNegativeInteger(value.total) &&
    (value.unitPrice === null ||
      value.unitPrice * value.quantity === value.total)
  );
}

function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
