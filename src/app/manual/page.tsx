"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  billStorageKey,
  calculateBillTotals,
  formatRupiah,
  formatSignedRupiah,
  getBillStoreSnapshot,
  getPendingSplitNameSnapshot,
  getServerBillStoreSnapshot,
  getServerPendingSplitNameSnapshot,
  pendingSplitNameReadError,
  parseBillSnapshot,
  setPendingSplitName,
  subscribeToPendingSplitNameStore,
  subscribeToBillStore,
  type AdditionalFee,
  type BillItem,
} from "../../lib/bill";
import {
  getReceiptScanDraftSnapshot,
  getServerReceiptScanDraftSnapshot,
  parseReceiptScanDraftSnapshot,
  setReceiptScanDraft,
  subscribeToReceiptScanDraftStore,
  type ReceiptReviewField,
  type ReceiptTotalField,
} from "../../lib/receipt-scan";

type DraftItem = {
  id: number;
  name: string;
  price: number | null;
  priceInput: string;
  totalPrice: number | null;
  totalPriceInput: string;
  priceMode: "unit" | "total";
  quantity: number | null;
  quantityInput: string;
  lineTotal: number | null;
  sourceLineIds: string[];
  sourceCellIds: string[];
  footerSourceReason: string | null;
  reviewFields: ReceiptReviewField[];
  sourceText?: string;
};

type DraftFee = {
  id: number;
  name: string;
  amount: number | null;
  amountInput: string;
  includedInTotal: boolean | null;
  reviewFields: ReceiptReviewField[];
  sourceText?: string;
};

type ItemFieldName = "name" | "price" | "totalPrice" | "quantity";
type FeeFieldName = "feeName" | "feeAmount";
type FieldErrors = Partial<Record<ItemFieldName, string>>;
type FeeErrors = Partial<Record<FeeFieldName, string>>;

function createDraftItem(
  id: number,
  item?: {
    name?: string | null;
    price?: number | null;
    quantity?: number | null;
    totalPrice?: number | null;
    priceMode?: "unit" | "total";
    lineTotal?: number | null;
    sourceLineIds?: string[];
    sourceCellIds?: string[];
    footerSourceReason?: string | null;
    reviewFields?: ReceiptReviewField[];
    sourceText?: string;
  },
): DraftItem {
  const price = item?.price ?? null;
  const quantity = item ? item.quantity ?? null : 1;
  const priceMode =
    item?.priceMode ??
    (item &&
    (item.lineTotal !== null && item.lineTotal !== undefined || price === null)
      ? "total"
      : "unit");
  const totalPrice =
    item?.totalPrice ??
    item?.lineTotal ??
    (priceMode === "unit" && price !== null && quantity !== null
      ? price * quantity
      : null);
  return {
    id,
    name: item?.name ?? "",
    price,
    priceInput:
      price !== null
        ? String(price).replace(".", ",")
        : "",
    totalPrice,
    totalPriceInput:
      totalPrice !== null ? String(totalPrice).replace(".", ",") : "",
    priceMode,
    quantity,
    quantityInput: item
      ? item.quantity === null || item.quantity === undefined
        ? ""
        : String(item.quantity)
      : "1",
    lineTotal: item?.lineTotal ?? null,
    sourceLineIds: item?.sourceLineIds ?? [],
    sourceCellIds: item?.sourceCellIds ?? [],
    footerSourceReason: item?.footerSourceReason ?? null,
    reviewFields: item?.reviewFields ?? [],
    sourceText: item?.sourceText,
  };
}

function createDraftFee(
  id: number,
  fee?: {
    name?: string | null;
    amount?: number | null;
    includedInTotal?: boolean | null;
    reviewFields?: ReceiptReviewField[];
    sourceText?: string;
  },
): DraftFee {
  return {
    id,
    name: fee?.name ?? "",
    amount: fee?.amount ?? null,
    amountInput:
      fee?.amount !== null && fee?.amount !== undefined
        ? String(fee.amount).replace(".", ",")
        : "",
    includedInTotal: fee
      ? fee.includedInTotal ?? null
      : false,
    reviewFields: fee?.reviewFields ?? [],
    sourceText: fee?.sourceText,
  };
}

function parsePrice(value: string): number | null {
  const trimmed = value.trim().replace(/^Rp\s*/i, "");
  if (!trimmed) return null;

  const normalized = trimmed.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;

  const price = Number(normalized);
  return Number.isSafeInteger(price) ? price : null;
}

function parseQuantity(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;

  const quantity = Number(value);
  return Number.isSafeInteger(quantity) ? quantity : null;
}

function getItemErrors(item: DraftItem): FieldErrors {
  const errors: FieldErrors = {};
  if (!item.name.trim()) errors.name = "Nama item belum diisi.";

  if (
    (item.priceInput.trim() && item.price === null) ||
    (item.price !== null &&
      (!Number.isSafeInteger(item.price) || item.price < 0))
  ) {
    errors.price = "Masukkan harga yang valid.";
  }

  if (
    item.totalPriceInput.trim() &&
    (item.totalPrice === null ||
      !Number.isSafeInteger(item.totalPrice) ||
      item.totalPrice < 0)
  ) {
    errors.totalPrice = "Masukkan total harga yang valid.";
  }

  if (!item.quantityInput.trim()) {
    errors.quantity = "Jumlah belum diisi.";
  } else if (
    item.quantity === null ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity <= 0
  ) {
    errors.quantity = "Masukkan jumlah bulat yang lebih dari 0.";
  }

  if (!item.priceInput.trim() && !item.totalPriceInput.trim()) {
    errors.totalPrice = "Isi Harga Satuan atau Total Harga.";
  } else if (
    item.price !== null &&
    item.totalPrice !== null &&
    item.quantity !== null &&
    item.price * item.quantity !== item.totalPrice
  ) {
    errors.totalPrice =
      "Total Harga harus sama dengan Harga Satuan × Kuantitas.";
  } else if (
    item.priceMode === "unit" &&
    item.price !== null &&
    item.quantity !== null &&
    !Number.isSafeInteger(item.price * item.quantity)
  ) {
    errors.totalPrice = "Total harga melebihi batas nilai yang didukung.";
  }
  return errors;
}

function getFeeErrors(fee: DraftFee): FeeErrors {
  const errors: FeeErrors = {};
  if (!fee.name.trim()) errors.feeName = "Nama biaya belum diisi.";

  if (!fee.amountInput.trim()) {
    errors.feeAmount = "Nominal biaya belum diisi.";
  } else if (
    fee.amount === null ||
    !Number.isSafeInteger(fee.amount) ||
    fee.amount < 0
  ) {
    errors.feeAmount = "Masukkan nominal yang valid.";
  }
  return errors;
}

function isValidDraftItem(
  item: DraftItem,
): item is DraftItem & { totalPrice: number; quantity: number } {
  const validPrice =
    item.price === null ||
    (Number.isSafeInteger(item.price) && item.price >= 0);
  return (
    item.name.trim().length > 0 &&
    validPrice &&
    (item.price !== null || item.totalPrice !== null) &&
    item.totalPrice !== null &&
    Number.isSafeInteger(item.totalPrice) &&
    item.totalPrice >= 0 &&
    item.quantity !== null &&
    Number.isSafeInteger(item.quantity) &&
    item.quantity > 0 &&
    (item.price === null ||
      item.price * item.quantity === item.totalPrice) &&
    (item.priceMode !== "unit" || item.price !== null) &&
    (item.priceMode !== "total" || item.totalPrice !== null) &&
    Number.isSafeInteger(item.price === null ? 0 : item.price * item.quantity)
  );
}

function isValidDraftFee(
  fee: DraftFee,
): fee is DraftFee & { amount: number } {
  return (
    fee.name.trim().length > 0 &&
    fee.amount !== null &&
    Number.isSafeInteger(fee.amount) &&
    fee.amount >= 0
  );
}

export default function ManualPage() {
  const router = useRouter();
  const savedSnapshot = useSyncExternalStore(
    subscribeToBillStore,
    getBillStoreSnapshot,
    getServerBillStoreSnapshot,
  );
  const pendingNameSnapshot = useSyncExternalStore(
    subscribeToPendingSplitNameStore,
    getPendingSplitNameSnapshot,
    getServerPendingSplitNameSnapshot,
  );
  const receiptScanDraftSnapshot = useSyncExternalStore(
    subscribeToReceiptScanDraftStore,
    getReceiptScanDraftSnapshot,
    getServerReceiptScanDraftSnapshot,
  );
  const receiptScanDraftState = parseReceiptScanDraftSnapshot(
    receiptScanDraftSnapshot,
  );
  const receiptScanDraft = receiptScanDraftState.draft;
  const parsedSnapshot = parseBillSnapshot(savedSnapshot);
  const baseItems = receiptScanDraft
    ? receiptScanDraft.items.map((item) =>
        createDraftItem(item.id, {
          name: item.name,
          price: item.unitPrice,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
          sourceLineIds: item.sourceLineIds,
          sourceCellIds: item.sourceCellIds,
          footerSourceReason: item.footerSourceReason,
          sourceText: item.sourceText,
          reviewFields: item.reviewFields.map((field) =>
            field === "unitPrice" ? "price" : field,
          ),
        }),
      )
    : parsedSnapshot.bill?.items.map((item) => createDraftItem(item.id, item)) ??
      [createDraftItem(1)];
  const baseFees = receiptScanDraft
    ? receiptScanDraft.fees.map((fee) => createDraftFee(fee.id, fee))
    : parsedSnapshot.bill?.fees.map((fee) => createDraftFee(fee.id, fee)) ?? [];
  const [editedSplitName, setEditedSplitName] = useState<string | null>(null);
  const [splitNameError, setSplitNameError] = useState<string | undefined>();
  const [editedItems, setEditedItems] = useState<DraftItem[] | null>(null);
  const [editedFees, setEditedFees] = useState<DraftFee[] | null>(null);
  const [editingPriceId, setEditingPriceId] = useState<number | null>(null);
  const [editingTotalPriceId, setEditingTotalPriceId] = useState<number | null>(
    null,
  );
  const [editingFeeId, setEditingFeeId] = useState<number | null>(null);
  const [editedReceiptTotal, setEditedReceiptTotal] = useState<
    number | null | undefined
  >(undefined);
  const [receiptTotalInput, setReceiptTotalInput] = useState("");
  const [editingReceiptTotal, setEditingReceiptTotal] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Record<string, true>>({});
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const nextItemIdRef = useRef(2);
  const nextFeeIdRef = useRef(1);
  const inputRefs = useRef(new Map<string, HTMLInputElement>());
  const splitNameRef = useRef<HTMLInputElement>(null);
  const splitName =
    editedSplitName ??
    (receiptScanDraft
      ? ""
      : pendingNameSnapshot !== null &&
    pendingNameSnapshot !== pendingSplitNameReadError &&
    pendingNameSnapshot
      ? pendingNameSnapshot
      : parsedSnapshot.bill?.splitName ?? "");
  const splitNameLoadError =
    !receiptScanDraft && pendingNameSnapshot === pendingSplitNameReadError
      ? "Nama Split Bill belum bisa dimuat. Coba muat ulang."
      : null;
  const items = editedItems ?? baseItems;
  const fees = editedFees ?? baseFees;
  const receiptTotal =
    editedReceiptTotal === undefined
      ? receiptScanDraft?.receiptTotal ??
        (receiptScanDraft
          ? null
          : parsedSnapshot.bill?.receiptTotal ?? null)
      : editedReceiptTotal;
  const receiptTotalError =
    receiptTotalInput.trim() !== "" && receiptTotal === null;
  const receiptTotalErrorId = "receipt-total-error";
  const receiptTotalDisplay =
    editingReceiptTotal || receiptTotalError
      ? receiptTotalInput
      : receiptTotal !== null
        ? formatRupiah(receiptTotal)
        : receiptTotalInput;

  function updateDraftItems(update: (current: DraftItem[]) => DraftItem[]) {
    setEditedItems((current) => update(current ?? baseItems));
  }

  function updateDraftFees(update: (current: DraftFee[]) => DraftFee[]) {
    setEditedFees((current) => update(current ?? baseFees));
  }

  function touchField(key: string) {
    setTouchedFields((current) => ({ ...current, [key]: true }));
  }

  function addItem() {
    const id = Math.max(
      nextItemIdRef.current,
      items.reduce((maxId, item) => Math.max(maxId, item.id), 0) + 1,
    );
    nextItemIdRef.current = id + 1;
    updateDraftItems((current) => [...current, createDraftItem(id)]);
    setSubmitError(null);
  }

  function removeItem(id: number) {
    updateDraftItems((current) => current.filter((item) => item.id !== id));
    setSubmitError(null);
  }

  function addFee() {
    const id = Math.max(
      nextFeeIdRef.current,
      fees.reduce((maxId, fee) => Math.max(maxId, fee.id), 0) + 1,
    );
    nextFeeIdRef.current = id + 1;
    updateDraftFees((current) => [...current, createDraftFee(id)]);
    setSubmitError(null);
  }

  function removeFee(id: number) {
    updateDraftFees((current) => current.filter((fee) => fee.id !== id));
    setSubmitError(null);
  }

  function updateItem(id: number, values: Partial<DraftItem>) {
    const editedFields: ReceiptReviewField[] = [];
    if (values.name !== undefined) editedFields.push("name");
    if (values.price !== undefined) editedFields.push("price");
    if (values.totalPrice !== undefined) editedFields.push("lineTotal");
    if (values.quantity !== undefined) editedFields.push("quantity");
    updateDraftItems((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              ...values,
              reviewFields: item.reviewFields.filter((field) => {
                if (editedFields.includes(field)) return false;
                const itemAmountsChanged =
                  values.price !== undefined || values.quantity !== undefined;
                return !(
                  field === "lineTotal" &&
                  item.lineTotal !== null &&
                  itemAmountsChanged
                );
              }),
            }
          : item,
      ),
    );
    setSubmitError(null);
  }

  function updateUnitPrice(id: number, priceInput: string) {
    const item = items.find((candidate) => candidate.id === id);
    if (!item) return;
    const price = parsePrice(priceInput);
    const usesUnitPrice = item.priceMode === "unit" || !item.totalPriceInput.trim();
    const values: Partial<DraftItem> = {
      price,
      priceInput,
      ...(usesUnitPrice ? { priceMode: "unit" as const } : {}),
    };
    if (usesUnitPrice) {
      const totalPrice =
        price !== null && item.quantity !== null
          ? price * item.quantity
          : null;
      values.totalPrice =
        totalPrice !== null && Number.isSafeInteger(totalPrice)
          ? totalPrice
          : null;
      values.totalPriceInput =
        values.totalPrice !== null ? String(values.totalPrice) : "";
    }
    updateItem(id, values);
  }

  function updateItemQuantity(id: number, quantityInput: string) {
    const item = items.find((candidate) => candidate.id === id);
    if (!item) return;
    const quantity =
      quantityInput === "" ? null : parseQuantity(quantityInput);
    const usesUnitPrice =
      item.priceMode === "unit" ||
      (!item.totalPriceInput.trim() && item.price !== null);
    const values: Partial<DraftItem> = {
      quantity,
      quantityInput,
      ...(usesUnitPrice ? { priceMode: "unit" as const } : {}),
    };
    if (usesUnitPrice) {
      const totalPrice =
        item.price !== null && quantity !== null
          ? item.price * quantity
          : null;
      values.totalPrice =
        totalPrice !== null && Number.isSafeInteger(totalPrice)
          ? totalPrice
          : null;
      values.totalPriceInput =
        values.totalPrice !== null ? String(values.totalPrice) : "";
    }
    updateItem(id, values);
  }

  function updateItemTotalPrice(id: number, totalPriceInput: string) {
    const item = items.find((candidate) => candidate.id === id);
    if (!item) return;

    if (!totalPriceInput.trim()) {
      updateItem(id, {
        priceMode: item.price === null ? "total" : "unit",
        totalPrice: null,
        totalPriceInput: "",
      });
      return;
    }

    updateItem(id, {
      priceMode: "total",
      totalPrice: parsePrice(totalPriceInput),
      totalPriceInput,
    });
  }

  function restoreCalculatedItemTotalPrice(id: number) {
    const item = items.find((candidate) => candidate.id === id);
    if (!item || item.price === null || item.totalPriceInput.trim()) return;

    const totalPrice =
      item.quantity !== null ? item.price * item.quantity : null;
    const safeTotal =
      totalPrice !== null && Number.isSafeInteger(totalPrice)
        ? totalPrice
        : null;
    updateItem(id, {
      priceMode: "unit",
      totalPrice: safeTotal,
      totalPriceInput: safeTotal === null ? "" : String(safeTotal),
    });
  }

  function updateFee(id: number, values: Partial<DraftFee>) {
    const editedFields: ReceiptReviewField[] = [];
    if (values.name !== undefined) editedFields.push("feeName");
    if (values.amount !== undefined) editedFields.push("feeAmount");
    if (values.includedInTotal !== undefined) {
      editedFields.push("includedInTotal");
    }
    updateDraftFees((current) =>
      current.map((fee) =>
        fee.id === id
          ? {
              ...fee,
              ...values,
              reviewFields: fee.reviewFields.filter(
                (field) => !editedFields.includes(field),
              ),
            }
          : fee,
      ),
    );
    setSubmitError(null);
  }

  function visibleItemError(item: DraftItem, field: ItemFieldName) {
    const relatedPriceFieldTouched =
      field === "totalPrice" &&
      (touchedFields[`${item.id}:price`] ||
        touchedFields[`${item.id}:quantity`]);
    if (
      !hasAttemptedSubmit &&
      !touchedFields[`${item.id}:${field}`] &&
      !relatedPriceFieldTouched
    ) {
      return undefined;
    }
    return getItemErrors(item)[field];
  }

  function visibleFeeError(fee: DraftFee, field: FeeFieldName) {
    if (!hasAttemptedSubmit && !touchedFields[`fee:${fee.id}:${field}`]) {
      return undefined;
    }
    return getFeeErrors(fee)[field];
  }

  function focusFirstError(key: string) {
    inputRefs.current.get(key)?.focus();
  }

  function handleContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHasAttemptedSubmit(true);
    setSubmitError(null);
    const savedSplitName = splitName.trim();
    if (!savedSplitName) {
      setSplitNameError("Nama Split Bill wajib diisi.");
      splitNameRef.current?.focus();
      return;
    }
    setSplitNameError(undefined);

    for (const item of items) {
      const errors = getItemErrors(item);
      const firstInvalidField = (
        ["name", "price", "quantity", "totalPrice"] as const
      ).find((field) => errors[field]);
      if (firstInvalidField) {
        focusFirstError(`${item.id}:${firstInvalidField}`);
        return;
      }
    }

    for (const fee of fees) {
      const errors = getFeeErrors(fee);
      const firstInvalidField = (
        ["feeName", "feeAmount"] as const
      ).find((field) => errors[field]);
      if (firstInvalidField) {
        focusFirstError(`fee:${fee.id}:${firstInvalidField}`);
        return;
      }
      if (fee.includedInTotal === null) {
        setSubmitError(
          "Tentukan apakah setiap biaya tambahan sudah termasuk dalam total struk.",
        );
        focusFirstError(`fee:${fee.id}:includedInTotal`);
        return;
      }
    }

    if (receiptTotalError) {
      focusFirstError("receiptTotal");
      return;
    }

    const savedItems: BillItem[] = items
      .filter(isValidDraftItem)
      .map((item) => ({
        id: item.id,
        name: item.name.trim(),
        price: item.price,
        quantity: item.quantity,
        totalPrice: item.totalPrice,
        priceMode: item.priceMode,
      }));
    const savedFees: AdditionalFee[] = fees
      .filter(isValidDraftFee)
      .map((fee) => ({
        id: fee.id,
        name: fee.name.trim(),
        amount: fee.amount,
        includedInTotal: fee.includedInTotal ?? false,
      }));

    if (savedItems.length !== items.length || savedFees.length !== fees.length) {
      setSubmitError("Periksa kembali data item dan biaya tambahan.");
      return;
    }

    const savedReceiptTotal =
      editedReceiptTotal === undefined
        ? receiptTotal
        : editedReceiptTotal;
    const totals = calculateBillTotals(
      savedItems,
      savedFees,
      savedReceiptTotal,
    );
    if (
      !Number.isSafeInteger(totals.calculatedTotal) ||
      !Number.isSafeInteger(totals.roundingAdjustment) ||
      !Number.isSafeInteger(totals.total)
    ) {
      setSubmitError("Total tagihan tidak valid. Periksa kembali nominalnya.");
      return;
    }

    const previousBill = receiptScanDraft ? null : parsedSnapshot.bill;
    const retainedItemIds = new Set(
      savedItems
        .filter((item) => {
          const previousItem = previousBill?.items.find(
            (candidate) => candidate.id === item.id,
          );
          if (
            !previousItem ||
            previousItem.name !== item.name
          ) {
            return false;
          }

          const allocatedQuantity = (previousBill?.participants ?? []).reduce(
            (total, participant) =>
              total +
              (participant.allocations[String(item.id)]?.quantity ?? 0),
            0,
          );
          return allocatedQuantity <= item.quantity;
        })
        .map((item) => item.id),
    );
    const savedParticipants = (previousBill?.participants ?? []).map(
      (participant) => ({
        ...participant,
        allocations: Object.fromEntries(
          Object.entries(participant.allocations).filter(([itemId]) =>
            retainedItemIds.has(Number(itemId)),
          ),
        ),
      }),
    );

    try {
      sessionStorage.setItem(
        billStorageKey,
        JSON.stringify({
          splitName: savedSplitName,
          items: savedItems,
          fees: savedFees,
          participants: savedParticipants,
          receiptTotal: savedReceiptTotal,
          ...totals,
          finalized: false,
        }),
      );
      setEditedSplitName(savedSplitName);
      setPendingSplitName(null);
      if (receiptScanDraft) setReceiptScanDraft(null);
    } catch {
      setSubmitError("Tagihan tidak dapat disimpan. Coba kembali.");
      return;
    }

    router.push("/split");
  }

  const calculationItems: BillItem[] = items.map((item) => ({
    id: item.id,
    name: item.name,
    price: item.price,
    quantity: item.quantity ?? 0,
    totalPrice: item.totalPrice,
    priceMode: item.priceMode,
  }));
  const calculationFees: AdditionalFee[] = fees.map((fee) => ({
    id: fee.id,
    name: fee.name,
    amount: fee.amount ?? 0,
    includedInTotal: fee.includedInTotal ?? false,
  }));
  const totals = calculateBillTotals(
    calculationItems,
    calculationFees,
    receiptTotal,
  );
  const detectedReceiptTotals: {
    field: ReceiptTotalField;
    label: string;
    amount: number | null;
  }[] = receiptScanDraft
    ? [
        {
          field: "subtotal" as const,
          label: "Subtotal",
          amount: receiptScanDraft.totals.subtotal,
        },
        { field: "tax" as const, label: "Pajak", amount: receiptScanDraft.totals.tax },
        {
          field: "service" as const,
          label: "Layanan",
          amount: receiptScanDraft.totals.service,
        },
        {
          field: "discount" as const,
          label: "Diskon",
          amount: receiptScanDraft.totals.discount,
        },
        { field: "total" as const, label: "Total", amount: receiptScanDraft.totals.total },
      ].filter(
        (entry) =>
          entry.amount !== null ||
          receiptScanDraft.totalsReviewFields.includes(entry.field),
      )
    : [];
  const inputClassName = (error?: string) =>
    `h-11 w-full rounded-xl border bg-white px-3 text-sm outline-none transition ${
      error
        ? "border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
        : "border-black/10 focus:border-[#F2D94E] focus:ring-2 focus:ring-[#F2D94E]/30"
    }`;

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white text-[#171717]">
      <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
        <Link href="/" className="group inline-flex items-center gap-2 text-sm font-semibold text-black/60 transition-colors duration-200 hover:text-black">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F2D94E] text-[#171717] transition-colors duration-200 group-hover:bg-[#E8CD42]">
            <i className="bi bi-arrow-left" aria-hidden="true" />
          </span>
          Kembali
        </Link>

        <form onSubmit={handleContinue}>
          {receiptScanDraftState.error && (
            <p
              role="alert"
              className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {receiptScanDraftState.error}
            </p>
          )}
          {receiptScanDraft && (
            <section className="mt-6 rounded-2xl border border-[#F2D94E]/70 bg-[#FFFDF1] p-4 sm:p-5">
              <p className="font-bold">Periksa hasil identifikasi struk</p>
              <p className="mt-1 text-sm leading-6 text-black/60">
                Kolom bertanda “Perlu diperiksa” belum terbaca dengan yakin.
                Pastikan nama, harga, jumlah, dan biaya sesuai foto struk.
              </p>
              {(receiptScanDraft.transaction.storeName ||
                receiptScanDraft.transaction.date ||
                receiptScanDraft.transaction.time) && (
                <p className="mt-2 text-xs text-black/55">
                  {[
                    receiptScanDraft.transaction.storeName,
                    receiptScanDraft.transaction.date,
                    receiptScanDraft.transaction.time,
                  ]
                    .filter((value): value is string => value !== null)
                    .join(" · ")}
                </p>
              )}
              {detectedReceiptTotals.length > 0 && (
                <p className="mt-2 text-xs text-black/55">
                  Nilai terdeteksi:{" "}
                  {detectedReceiptTotals
                    .map(({ field, label, amount }) => {
                      const needsReview =
                        receiptScanDraft.totalsReviewFields.includes(field);
                      if (amount === null) return `${label} perlu diperiksa`;
                      return `${label} ${formatRupiah(amount)}${needsReview ? " (perlu diperiksa)" : ""}`;
                    })
                    .join(" · ")}
                </p>
              )}
              {(receiptScanDraft.transaction.cashier ||
                receiptScanDraft.transaction.transactionNumber ||
                receiptScanDraft.transaction.paymentMethod) && (
                <details className="mt-2 text-xs text-black/55">
                  <summary className="cursor-pointer font-semibold">
                    Detail transaksi
                  </summary>
                  <ul className="mt-1 space-y-1">
                    {receiptScanDraft.transaction.cashier && (
                      <li>Kasir: {receiptScanDraft.transaction.cashier}</li>
                    )}
                    {receiptScanDraft.transaction.transactionNumber && (
                      <li>
                        Nomor transaksi:{" "}
                        {receiptScanDraft.transaction.transactionNumber}
                      </li>
                    )}
                    {receiptScanDraft.transaction.paymentMethod && (
                      <li>
                        Metode pembayaran:{" "}
                        {receiptScanDraft.transaction.paymentMethod}
                      </li>
                    )}
                  </ul>
                </details>
              )}
              {receiptScanDraft.discounts.length > 0 && (
                <div className="mt-3 rounded-xl bg-white/80 px-3 py-2 text-sm text-black/70">
                  <p className="font-semibold">
                    Diskon terdeteksi, tetapi tidak dimasukkan sebagai biaya
                    tambahan:
                  </p>
                  <ul className="mt-1 list-inside list-disc">
                    {receiptScanDraft.discounts.map((discount, index) => (
                      <li key={`${discount.sourceText}-${index}`}>
                        {discount.name ?? "Diskon"}:{" "}
                        {discount.amount === null
                          ? "nominal perlu diperiksa"
                          : formatRupiah(discount.amount)}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs">
                    Periksa Total pada Struk dan sesuaikan data sebelum lanjut.
                  </p>
                </div>
              )}
              {receiptScanDraft.warnings.length > 0 && (
                <ul className="mt-3 list-inside list-disc text-xs text-black/60">
                  {receiptScanDraft.warnings.map((warning, index) => (
                    <li key={`${warning}-${index}`}>{warning}</li>
                  ))}
                </ul>
              )}
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-semibold">
                  Teks struk yang terbaca
                </summary>
                <ol className="mt-2 max-h-48 list-inside list-decimal space-y-1 overflow-y-auto rounded-xl bg-white/80 p-3 text-xs text-black/65">
                  {receiptScanDraft.ocrLines.map((line) => (
                    <li key={line.id}>{line.text}</li>
                  ))}
                </ol>
              </details>
            </section>
          )}
          <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_280px]">
            <div className="space-y-8">
              <section>
                <p className="text-sm font-semibold text-black/50">Input manual</p>
                <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Daftar pesanan</h1>

                <label className="mt-6 block">
                  <span className="mb-1.5 block text-xs font-bold text-black/50">
                    Nama Split Bill
                  </span>
                  <input
                    ref={splitNameRef}
                    value={splitName}
                    onChange={(event) => {
                      setEditedSplitName(event.target.value);
                      setSplitNameError(undefined);
                    }}
                    aria-invalid={Boolean(splitNameError)}
                    aria-describedby={
                      splitNameError ? "split-name-error" : undefined
                    }
                    placeholder="Contoh: Makan di Misoa"
                    className={inputClassName(splitNameError)}
                  />
                  {splitNameError && (
                    <span
                      id="split-name-error"
                      className="mt-1 block text-xs text-red-600"
                    >
                      {splitNameError}
                    </span>
                  )}
                </label>

                <div className="mt-6 space-y-3">
                  {items.map((item, index) => {
                    const nameError = visibleItemError(item, "name");
                    const priceError = visibleItemError(item, "price");
                    const totalPriceError = visibleItemError(item, "totalPrice");
                    const quantityError = visibleItemError(item, "quantity");
                    const inputLineTotal =
                      item.price !== null && item.quantity !== null
                        ? item.price * item.quantity
                        : null;
                    const lineTotalMismatch =
                      item.lineTotal !== null &&
                      inputLineTotal !== null &&
                      item.lineTotal !== inputLineTotal;
                    const nameErrorId = `item-${item.id}-name-error`;
                    const priceErrorId = `item-${item.id}-price-error`;
                    const totalPriceErrorId = `item-${item.id}-total-price-error`;
                    const quantityErrorId = `item-${item.id}-quantity-error`;

                    return (
                      <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_44px] gap-x-3 gap-y-3 rounded-2xl border border-black/10 bg-[#F4F4F2] p-4 sm:grid-cols-[minmax(0,1fr)_140px_140px_90px_44px] sm:gap-3">
                        <label className="col-start-1 row-start-1 min-w-0">
                          <span className="mb-1.5 block text-xs font-bold text-black/50">
                            Nama item {index + 1}
                            {item.reviewFields.includes("name") && (
                              <span className="ml-2 font-semibold text-amber-700">Perlu diperiksa</span>
                            )}
                          </span>
                          <input
                            ref={(element) => {
                              const key = `${item.id}:name`;
                              if (element) inputRefs.current.set(key, element);
                              else inputRefs.current.delete(key);
                            }}
                            value={item.name}
                            onChange={(event) => updateItem(item.id, { name: event.target.value })}
                            onBlur={() => touchField(`${item.id}:name`)}
                            aria-invalid={Boolean(nameError)}
                            aria-describedby={nameError ? nameErrorId : undefined}
                            placeholder="Contoh: Nasi goreng"
                            className={inputClassName(nameError)}
                          />
                          {nameError && <span id={nameErrorId} className="mt-1 block text-xs text-red-600">{nameError}</span>}
                        </label>

                        <div className="col-span-2 row-start-2 grid grid-cols-2 gap-3 sm:contents">
                          <label className="min-w-0">
                            <span className="mb-1.5 block text-xs font-bold text-black/50">
                              Harga satuan
                              {item.reviewFields.includes("price") && (
                                <span className="ml-2 font-semibold text-amber-700">Perlu diperiksa</span>
                              )}
                            </span>
                            <input
                              ref={(element) => {
                                const key = `${item.id}:price`;
                                if (element) inputRefs.current.set(key, element);
                                else inputRefs.current.delete(key);
                              }}
                              type="text"
                              inputMode="decimal"
                              value={
                                editingPriceId === item.id
                                  ? item.priceInput
                                  : item.price !== null
                                    ? formatRupiah(item.price)
                                    : item.priceInput
                              }
                              onFocus={() => {
                                setEditingPriceId(item.id);
                                if (item.price !== null) {
                                  updateItem(item.id, {
                                    priceInput: String(item.price).replace(".", ","),
                                  });
                                }
                              }}
                              onChange={(event) => {
                                const priceInput = event.target.value;
                                updateUnitPrice(item.id, priceInput);
                              }}
                              onBlur={() => {
                                touchField(`${item.id}:price`);
                                setEditingPriceId((current) =>
                                  current === item.id ? null : current,
                                );
                              }}
                              aria-invalid={Boolean(priceError)}
                              aria-describedby={priceError ? priceErrorId : undefined}
                              placeholder="0"
                              className={inputClassName(priceError)}
                            />
                            {priceError && <span id={priceErrorId} className="mt-1 block text-xs text-red-600">{priceError}</span>}
                          </label>

                          <label className="order-3 min-w-0 sm:order-none">
                            <span className="mb-1.5 block text-xs font-bold text-black/50">
                              Total Harga
                            </span>
                            <input
                              ref={(element) => {
                                const key = `${item.id}:totalPrice`;
                                if (element) inputRefs.current.set(key, element);
                                else inputRefs.current.delete(key);
                              }}
                              type="text"
                              inputMode="decimal"
                              value={
                                editingTotalPriceId === item.id
                                  ? item.totalPriceInput
                                  : item.totalPrice !== null
                                    ? formatRupiah(item.totalPrice)
                                    : item.totalPriceInput
                              }
                              onFocus={() => {
                                setEditingTotalPriceId(item.id);
                                if (item.totalPrice !== null) {
                                  updateItem(item.id, {
                                    totalPriceInput: String(item.totalPrice).replace(".", ","),
                                  });
                                }
                              }}
                              onChange={(event) =>
                                updateItemTotalPrice(item.id, event.target.value)
                              }
                              onBlur={() => {
                                touchField(`${item.id}:totalPrice`);
                                restoreCalculatedItemTotalPrice(item.id);
                                setEditingTotalPriceId((current) =>
                                  current === item.id ? null : current,
                                );
                              }}
                              aria-invalid={Boolean(totalPriceError)}
                              aria-describedby={
                                totalPriceError ? totalPriceErrorId : undefined
                              }
                              placeholder="0"
                              className={inputClassName(totalPriceError)}
                            />
                            {totalPriceError && (
                              <span
                                id={totalPriceErrorId}
                                className="mt-1 block text-xs text-red-600"
                              >
                                {totalPriceError}
                              </span>
                            )}
                            {!totalPriceError && (
                              <span className="mt-1 block text-[11px] leading-4 text-black/45">
                                {item.priceMode === "unit" && item.price !== null
                                  ? "Dihitung dari harga satuan × kuantitas."
                                  : "Pembagian mengikuti kuantitas yang diambil."}
                              </span>
                            )}
                          </label>

                          <label className="order-2 min-w-0 sm:order-none">
                            <span className="mb-1.5 block text-xs font-bold text-black/50">
                              Jumlah
                              {item.reviewFields.includes("quantity") && (
                                <span className="ml-2 font-semibold text-amber-700">Perlu diperiksa</span>
                              )}
                            </span>
                            <input
                              ref={(element) => {
                                const key = `${item.id}:quantity`;
                                if (element) inputRefs.current.set(key, element);
                                else inputRefs.current.delete(key);
                              }}
                              type="text"
                              inputMode="numeric"
                              value={item.quantityInput}
                              onChange={(event) => {
                                const quantityInput = event.target.value;
                                updateItemQuantity(item.id, quantityInput);
                              }}
                              onBlur={() => touchField(`${item.id}:quantity`)}
                              aria-invalid={Boolean(quantityError)}
                              aria-describedby={quantityError ? quantityErrorId : undefined}
                              placeholder="1"
                              className={inputClassName(quantityError)}
                            />
                            {quantityError && <span id={quantityErrorId} className="mt-1 block text-xs text-red-600">{quantityError}</span>}
                          </label>
                        </div>

                        <button type="button" onClick={() => removeItem(item.id)} disabled={items.length === 1} aria-label={`Hapus item ${index + 1}`} className="col-start-2 row-start-1 mt-6 flex h-11 w-11 items-center justify-center justify-self-end rounded-xl border border-black/10 bg-white text-black/60 transition hover:border-red-200 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 sm:col-start-5 sm:row-start-1 sm:justify-self-auto">
                          <i className="bi bi-trash3" aria-hidden="true" />
                        </button>

                        {item.sourceText && (
                          <p className="col-span-2 text-xs text-black/50 sm:col-span-5">
                            Teks struk: {item.sourceText}
                            {item.reviewFields.includes("lineTotal") &&
                              item.lineTotal === null && (
                                <span className="ml-2 font-semibold text-amber-700">
                                  Total baris perlu diperiksa
                                </span>
                              )}
                          </p>
                        )}
                        {item.lineTotal !== null && (
                          <p className="col-span-2 text-xs text-black/55 sm:col-span-5">
                            Total baris struk: {formatRupiah(item.lineTotal)}
                            {item.reviewFields.includes("lineTotal") && (
                              <span className="ml-2 font-semibold text-amber-700">
                                Perlu diperiksa
                              </span>
                            )}
                            {lineTotalMismatch && inputLineTotal !== null && (
                              <span className="ml-2 text-red-700">
                                Hasil input: {formatRupiah(inputLineTotal)}.
                                Nominal tidak diubah.
                              </span>
                            )}
                          </p>
                        )}

                        <div className="col-span-2 flex items-center justify-between border-t border-black/5 pt-3 text-sm sm:col-span-5">
                          <span className="text-xs font-semibold text-black/50">Subtotal pesanan</span>
                          <span className="font-bold">
                            {formatRupiah(item.totalPrice ?? 0)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button type="button" onClick={addItem} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-black/20 bg-white text-sm font-bold transition hover:border-[#F2D94E] hover:bg-[#FFFDF1]">
                  <i className="bi bi-plus-lg" aria-hidden="true" />
                  Tambah item
                </button>
              </section>

              <section>
                <h2 className="mt-1 text-2xl font-extrabold tracking-tight">Biaya Tambahan</h2>
                <p className="mt-2 text-sm text-black/55">
                  Biaya tambahan dibagi rata. Tandai biaya yang sudah termasuk dalam total tagihan agar tidak dihitung lagi.
                </p>

                <div className="mt-5 space-y-3">
                  {fees.map((fee, index) => {
                    const nameError = visibleFeeError(fee, "feeName");
                    const amountError = visibleFeeError(fee, "feeAmount");
                    const nameErrorId = `fee-${fee.id}-name-error`;
                    const amountErrorId = `fee-${fee.id}-amount-error`;

                    return (
                      <div key={fee.id} className="grid grid-cols-[minmax(0,1fr)_44px] gap-3 rounded-2xl border border-black/10 bg-[#F4F4F2] p-4 sm:grid-cols-[minmax(0,1fr)_minmax(150px,180px)_44px]">
                        <label className="col-start-1 row-start-1 min-w-0">
                          <span className="mb-1.5 block text-xs font-bold text-black/50">
                            Nama biaya {index + 1}
                            {fee.reviewFields.includes("feeName") && (
                              <span className="ml-2 font-semibold text-amber-700">Perlu diperiksa</span>
                            )}
                          </span>
                          <input
                            ref={(element) => {
                              const key = `fee:${fee.id}:feeName`;
                              if (element) inputRefs.current.set(key, element);
                              else inputRefs.current.delete(key);
                            }}
                            value={fee.name}
                            onChange={(event) => updateFee(fee.id, { name: event.target.value })}
                            onBlur={() => touchField(`fee:${fee.id}:feeName`)}
                            aria-invalid={Boolean(nameError)}
                            aria-describedby={nameError ? nameErrorId : undefined}
                            placeholder="Contoh: Pajak PB1"
                            className={inputClassName(nameError)}
                          />
                          {nameError && <span id={nameErrorId} className="mt-1 block text-xs text-red-600">{nameError}</span>}
                        </label>

                        <label className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                          <span className="mb-1.5 block text-xs font-bold text-black/50">
                            Nominal biaya
                            {fee.reviewFields.includes("feeAmount") && (
                              <span className="ml-2 font-semibold text-amber-700">Perlu diperiksa</span>
                            )}
                          </span>
                          <input
                            ref={(element) => {
                              const key = `fee:${fee.id}:feeAmount`;
                              if (element) inputRefs.current.set(key, element);
                              else inputRefs.current.delete(key);
                            }}
                            type="text"
                            inputMode="decimal"
                            value={
                              editingFeeId === fee.id
                                ? fee.amountInput
                                : fee.amount !== null
                                  ? formatRupiah(fee.amount)
                                  : fee.amountInput
                            }
                            onFocus={() => {
                              setEditingFeeId(fee.id);
                              if (fee.amount !== null) {
                                updateFee(fee.id, {
                                  amountInput: String(fee.amount).replace(".", ","),
                                });
                              }
                            }}
                            onChange={(event) => {
                              const amountInput = event.target.value;
                              updateFee(fee.id, {
                                amount: parsePrice(amountInput),
                                amountInput,
                              });
                            }}
                            onBlur={() => {
                              touchField(`fee:${fee.id}:feeAmount`);
                              setEditingFeeId((current) =>
                                current === fee.id ? null : current,
                              );
                            }}
                            aria-invalid={Boolean(amountError)}
                            aria-describedby={amountError ? amountErrorId : undefined}
                            placeholder="0"
                            className={inputClassName(amountError)}
                          />
                          {amountError && <span id={amountErrorId} className="mt-1 block text-xs text-red-600">{amountError}</span>}
                        </label>

                        <button type="button" onClick={() => removeFee(fee.id)} aria-label={`Hapus biaya ${index + 1}`} className="col-start-2 row-start-1 mt-6 flex h-11 w-11 items-center justify-center self-start justify-self-end rounded-xl border border-black/10 bg-white text-black/60 transition hover:border-red-200 hover:text-red-600 sm:col-start-3 sm:row-start-1 sm:mt-6">
                          <i className="bi bi-trash3" aria-hidden="true" />
                        </button>

                        {fee.sourceText && (
                          <p className="col-span-2 text-xs text-black/50 sm:col-span-3">
                            Teks struk: {fee.sourceText}
                          </p>
                        )}

                        {fee.includedInTotal === null ? (
                          <fieldset className="col-span-2 text-xs text-black/65 sm:col-span-3">
                            <legend className="mb-2 font-semibold text-amber-700">
                              Perlu diperiksa: apakah sudah termasuk dalam total?
                            </legend>
                            <div className="flex flex-wrap gap-4">
                              <label className="flex items-center gap-2">
                                <input
                                  ref={(element) => {
                                    const key = `fee:${fee.id}:includedInTotal`;
                                    if (element) inputRefs.current.set(key, element);
                                    else inputRefs.current.delete(key);
                                  }}
                                  type="radio"
                                  name={`fee-${fee.id}-included`}
                                  checked={fee.includedInTotal === true}
                                  onChange={() => updateFee(fee.id, { includedInTotal: true })}
                                  className="h-4 w-4 accent-[#F2D94E]"
                                />
                                Sudah termasuk
                              </label>
                              <label className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name={`fee-${fee.id}-included`}
                                  checked={fee.includedInTotal === false}
                                  onChange={() => updateFee(fee.id, { includedInTotal: false })}
                                  className="h-4 w-4 accent-[#F2D94E]"
                                />
                                Belum termasuk
                              </label>
                            </div>
                          </fieldset>
                        ) : (
                          <label className="col-span-2 flex items-start gap-2 text-xs text-black/65 sm:col-span-3">
                            <input
                              type="checkbox"
                              checked={fee.includedInTotal === true}
                              onChange={(event) => updateFee(fee.id, { includedInTotal: event.target.checked })}
                              className="mt-0.5 h-5 w-5 shrink-0 accent-[#F2D94E]"
                            />
                            Sudah termasuk dalam total tagihan
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>

                <button type="button" onClick={addFee} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-black/20 bg-white text-sm font-bold transition hover:border-[#F2D94E] hover:bg-[#FFFDF1]">
                  <i className="bi bi-plus-lg" aria-hidden="true" />
                  Tambah biaya tambahan
                </button>
              </section>
            </div>

            <aside className="h-fit rounded-2xl border border-black/10 bg-[#F4F4F2] p-5 shadow-[0_10px_30px_rgba(0,0,0,0.05)] lg:sticky lg:top-24">
              <p className="text-sm font-semibold text-black/50">Ringkasan</p>
              <div className="mt-5 space-y-3 border-t border-dashed border-black/15 pt-5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">Subtotal pesanan</span>
                  <span>{formatRupiah(totals.itemsSubtotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">Biaya tambahan</span>
                  <span>{formatRupiah(totals.additionalFeesTotal)}</span>
                </div>
                <label className="block border-t border-black/10 pt-3">
                  <span className="mb-1.5 block text-sm font-semibold">
                    Total pada Struk <span className="font-normal text-black/45">(opsional)</span>
                  </span>
                  <input
                    ref={(element) => {
                      if (element) inputRefs.current.set("receiptTotal", element);
                      else inputRefs.current.delete("receiptTotal");
                    }}
                    type="text"
                    inputMode="numeric"
                    value={receiptTotalDisplay}
                    onFocus={() => {
                      setEditingReceiptTotal(true);
                      if (!receiptTotalError) {
                        setReceiptTotalInput(
                          receiptTotal === null ? "" : String(receiptTotal),
                        );
                      }
                    }}
                    onChange={(event) => {
                      const value = event.target.value;
                      setReceiptTotalInput(value);
                      setEditedReceiptTotal(parsePrice(value));
                    }}
                    onBlur={() => setEditingReceiptTotal(false)}
                    aria-invalid={receiptTotalError}
                    aria-describedby={
                      receiptTotalError ? receiptTotalErrorId : undefined
                    }
                    placeholder="Contoh: 299000"
                    className={inputClassName(
                      receiptTotalError ? "Masukkan total yang valid." : undefined,
                    )}
                  />
                  <span className="mt-1 block text-xs text-black/50">
                    Kosongkan jika ingin memakai total sementara.
                  </span>
                  {receiptTotalError && (
                    <span
                      id={receiptTotalErrorId}
                      className="mt-1 block text-xs text-red-600"
                    >
                      Masukkan total yang valid atau kosongkan.
                    </span>
                  )}
                </label>
                <div className="flex items-center justify-between gap-3 font-semibold">
                  <span>Total sementara</span>
                  <span>{formatRupiah(totals.calculatedTotal)}</span>
                </div>
                {totals.roundingAdjustment !== 0 && (
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span>Penyesuaian Pembulatan</span>
                    <span className="font-semibold">
                      {formatSignedRupiah(totals.roundingAdjustment)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 border-t border-black/10 pt-3 font-extrabold">
                  <span>Total tagihan</span>
                  <span>{formatRupiah(totals.total)}</span>
                </div>
              </div>
              {(submitError ?? parsedSnapshot.error ?? splitNameLoadError) && <p role="alert" className="mt-4 text-sm text-red-600">{submitError ?? parsedSnapshot.error ?? splitNameLoadError}</p>}
              <button type="submit" className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#F2D94E] text-sm font-bold transition hover:bg-[#e8cd42]">
                Lanjut
                <i className="bi bi-arrow-up-right" aria-hidden="true" />
              </button>
            </aside>
          </div>
        </form>
      </main>
    </div>
  );
}
