"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  useState,
  useSyncExternalStore,
} from "react";
import {
  billStorageKey,
  calculateParticipantItemsSubtotal,
  calculateRoundingAdjustmentShares,
  calculateSharedFeeShares,
  formatRupiah,
  formatSignedRupiah,
  getBillItemTotal,
  getBillStoreSnapshot,
  getServerBillStoreSnapshot,
  parseBillSnapshot,
  subscribeToBillStore,
  type BillParticipant,
  type ItemAllocation,
  type SavedBill,
} from "../../lib/bill";
import { getParticipantInitials } from "../../lib/participants";

type BillPageState =
  | { status: "loading" }
  | { status: "ready"; bill: SavedBill }
  | { status: "error"; message: string };

function allocatedQuantity(
  participants: BillParticipant[],
  itemId: number,
  excludedParticipantId?: number,
): number {
  return participants.reduce((total, participant) => {
    if (participant.id === excludedParticipantId) return total;
    const quantity = participant.allocations[String(itemId)]?.quantity;
    return total + (quantity ?? 0);
  }, 0);
}

export default function SplitPage() {
  const router = useRouter();
  const saved = useSyncExternalStore(
    subscribeToBillStore,
    getBillStoreSnapshot,
    getServerBillStoreSnapshot,
  );
  const parsed = parseBillSnapshot(saved);
  const [billOverride, setBillOverride] = useState<SavedBill | null>(null);
  const [showSplit, setShowSplit] = useState(false);
  const [attemptedFinalize, setAttemptedFinalize] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [activeParticipantId, setActiveParticipantId] = useState<number | null>(
    null,
  );
  const [isAddingParticipant, setIsAddingParticipant] = useState(false);
  const [newParticipantName, setNewParticipantName] = useState("");
  const [addParticipantError, setAddParticipantError] = useState<string | null>(
    null,
  );
  const bill = billOverride ?? parsed.bill;
  const state: BillPageState =
    saved === null
      ? { status: "loading" }
      : parsed.error
        ? { status: "error", message: parsed.error }
        : bill
          ? { status: "ready", bill }
          : {
              status: "error",
              message: "Tagihan belum tersedia. Silakan isi daftar pesanan dulu.",
            };

  function persistBill(updated: SavedBill): boolean {
    setBillOverride(updated);
    setStorageError(null);
    try {
      sessionStorage.setItem(billStorageKey, JSON.stringify(updated));
      return true;
    } catch {
      setStorageError("Perubahan tidak dapat disimpan. Coba kembali.");
      return false;
    }
  }

  function updateParticipants(
    update: (participants: BillParticipant[]) => BillParticipant[],
  ) {
    if (!bill) return;
    persistBill({
      ...bill,
      participants: update(bill.participants),
      finalized: false,
    });
  }

  function startSplitting() {
    if (!bill) return;
    setShowSplit(true);
    if (bill.participants.length > 0 && activeParticipantId === null) {
      setActiveParticipantId(bill.participants[0].id);
    }
  }

  function showAddParticipantForm() {
    setIsAddingParticipant(true);
    setAddParticipantError(null);
  }

  function saveParticipant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bill) return;
    const name = newParticipantName.trim();
    if (!name) {
      setAddParticipantError("Masukkan nama orang.");
      return;
    }

    const id =
      bill.participants.reduce(
        (maxId, participant) => Math.max(maxId, participant.id),
        0,
      ) + 1;
    updateParticipants((participants) => [
      ...participants,
      { id, name, allocations: {} },
    ]);
    setActiveParticipantId(id);
    setIsAddingParticipant(false);
    setNewParticipantName("");
    setAddParticipantError(null);
  }

  function removeParticipant(participantId: number) {
    if (!bill) return;
    const remainingParticipants = bill.participants.filter(
      (participant) => participant.id !== participantId,
    );
    updateParticipants(() => remainingParticipants);
    if (activeParticipantId === participantId) {
      setActiveParticipantId(remainingParticipants[0]?.id ?? null);
    }
  }

  function updateParticipantName(participantId: number, name: string) {
    updateParticipants((participants) =>
      participants.map((participant) =>
        participant.id === participantId ? { ...participant, name } : participant,
      ),
    );
  }

  function toggleItem(
    participantId: number,
    itemId: number,
    checked: boolean,
  ) {
    if (!bill) return;
    const item = bill.items.find((candidate) => candidate.id === itemId);
    const participant = bill.participants.find(
      (candidate) => candidate.id === participantId,
    );
    if (!item || !participant) return;

    const key = String(itemId);
    if (!checked) {
      updateParticipants((participants) =>
        participants.map((candidate) => {
          if (candidate.id !== participantId) return candidate;
          const allocations = { ...candidate.allocations };
          delete allocations[key];
          return { ...candidate, allocations };
        }),
      );
      return;
    }

    const available =
      item.quantity -
      allocatedQuantity(bill.participants, itemId, participantId);
    if (available < 1) return;

    updateParticipants((participants) =>
      participants.map((candidate) =>
        candidate.id === participantId
          ? {
              ...candidate,
              allocations: {
                ...candidate.allocations,
                [key]: { quantity: 1, input: "1" },
              },
            }
          : candidate,
      ),
    );
  }

  function updateAllocation(
    participantId: number,
    itemId: number,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    if (!bill) return;
    const item = bill.items.find((candidate) => candidate.id === itemId);
    if (!item) return;

    const input = event.target.value;
    const available =
      item.quantity -
      allocatedQuantity(bill.participants, itemId, participantId);
    const parsedQuantity =
      /^\d+$/.test(input) && input !== "" ? Number(input) : null;
    const quantity =
      parsedQuantity !== null &&
      Number.isSafeInteger(parsedQuantity) &&
      parsedQuantity > 0 &&
      parsedQuantity <= available
        ? parsedQuantity
        : null;

    updateParticipants((participants) =>
      participants.map((participant) =>
        participant.id === participantId
          ? {
              ...participant,
              allocations: {
                ...participant.allocations,
                [String(itemId)]: { quantity, input },
              },
            }
          : participant,
      ),
    );
  }

  function participantTotals(currentBill: SavedBill) {
    const feeShares = calculateSharedFeeShares(
      currentBill.fees,
      currentBill.participants.length,
    );
    const roundingShares = calculateRoundingAdjustmentShares(
      currentBill.roundingAdjustment,
      currentBill.participants.length,
    );
    return currentBill.participants.map(
      (participant, index) =>
        calculateParticipantItemsSubtotal(
          currentBill.items,
          currentBill.participants,
          index,
        ) +
        feeShares[index] +
        roundingShares[index],
    );
  }

  function finalizeSplit() {
    if (!bill) return;
    setAttemptedFinalize(true);

    const allNamesPresent =
      bill.participants.length >= 2 &&
      bill.participants.every((participant) => participant.name.trim());
    const allItemsAllocated = bill.items.every(
      (item) =>
        allocatedQuantity(bill.participants, item.id) === item.quantity,
    );
    const allocationsAreValid = bill.participants.every((participant) =>
      Object.values(participant.allocations).every(
        (allocation: ItemAllocation) =>
          allocation.quantity !== null &&
          Number.isSafeInteger(allocation.quantity) &&
          allocation.quantity > 0,
      ),
    );

    if (!allNamesPresent || !allItemsAllocated || !allocationsAreValid) return;

    const totals = participantTotals(bill);
    const distributedTotal = totals.reduce(
      (total, amount) => total + amount,
      0,
    );
    if (distributedTotal !== bill.total) {
      setStorageError("Jumlah pembayaran belum sesuai dengan total tagihan. Periksa kembali pesanan.");
      return;
    }

    if (persistBill({ ...bill, finalized: true })) {
      router.push("/split/result");
    }
  }

  const isSplitting =
    showSplit || Boolean(bill && bill.participants.length > 0);
  const people = state.status === "ready" ? state.bill.participants : [];
  const activeParticipant =
    people.find((participant) => participant.id === activeParticipantId) ??
    people[0] ??
    null;
  const activeParticipantIndex = activeParticipant
    ? people.findIndex((participant) => participant.id === activeParticipant.id)
    : -1;
  const activeParticipantSubtotal =
    state.status === "ready" && activeParticipant
      ? calculateParticipantItemsSubtotal(
          state.bill.items,
          state.bill.participants,
          activeParticipantIndex,
        )
      : 0;
  const activeFeeShare =
    state.status === "ready" && activeParticipant
      ? (calculateSharedFeeShares(
          state.bill.fees,
          state.bill.participants.length,
        )[activeParticipantIndex] ?? 0)
      : 0;
  const activeRoundingShare =
    state.status === "ready" && activeParticipant
      ? (calculateRoundingAdjustmentShares(
          state.bill.roundingAdjustment,
          state.bill.participants.length,
        )[activeParticipantIndex] ?? 0)
      : 0;
  const activeParticipantTotal =
    activeParticipantSubtotal + activeFeeShare + activeRoundingShare;
  const activeNameInvalid =
    attemptedFinalize && Boolean(activeParticipant && !activeParticipant.name.trim());
  const inputClassName = (invalid: boolean) =>
    `h-10 w-full rounded-lg border bg-white px-3 text-sm outline-none transition ${
      invalid
        ? "border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20"
        : "border-black/10 focus:border-[#F2D94E] focus:ring-2 focus:ring-[#F2D94E]/30"
    }`;

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white text-[#171717]">
      <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
        <Link href="/manual" className="group inline-flex items-center gap-2 text-sm font-semibold text-black/60 transition-colors duration-200 hover:text-black">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F2D94E] text-[#171717] transition-colors duration-200 group-hover:bg-[#E8CD42]">
            <i className="bi bi-arrow-left" aria-hidden="true" />
          </span>
          Kembali ke input
        </Link>

        {state.status === "loading" && (
          <p className="mt-8 text-sm text-black/60">Memuat tagihan...</p>
        )}

        {state.status === "error" && (
          <div className="mt-8 rounded-3xl border border-black/10 bg-[#F4F4F2] p-6">
            <p role="alert" className="text-sm text-red-600">{state.message}</p>
          </div>
        )}

        {state.status === "ready" && (
          <>
            <section className="mt-6 rounded-3xl border border-black/10 bg-[#F4F4F2] p-5 shadow-[0_10px_30px_rgba(0,0,0,0.05)] sm:p-7">
              <p className="text-xs font-bold tracking-[0.16em] text-black/45">RINGKASAN PESANAN</p>
              <div className="mt-4 divide-y divide-black/10">
                {state.bill.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-4 py-4 first:pt-1">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold">{item.name}</p>
                      <p className="mt-1 text-xs text-black/55">
                        {item.price !== null
                          ? `${item.quantity} × ${formatRupiah(item.price)}`
                          : `${item.quantity} item · total ${formatRupiah(getBillItemTotal(item))}`}
                      </p>
                    </div>
                    <p className="shrink-0 text-right text-sm font-bold">
                      {formatRupiah(getBillItemTotal(item))}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-2 flex items-center justify-between gap-4 border-t border-dashed border-black/20 pt-4">
                <span className="text-sm font-bold">Subtotal pesanan</span>
                <span className="text-sm font-bold">
                  {formatRupiah(state.bill.itemsSubtotal)}
                </span>
              </div>

              {state.bill.fees.length > 0 && (
                <div className="mt-5 border-t border-black/10 pt-4">
                  <p className="text-xs font-bold tracking-[0.12em] text-black/45">BIAYA TAMBAHAN</p>
                  <div className="mt-2 space-y-2">
                    {state.bill.fees.map((fee) => (
                      <div key={fee.id} className="flex items-start justify-between gap-4 text-sm">
                        <div className="min-w-0">
                          <p className="break-words font-medium">{fee.name}</p>
                          <p className="text-xs text-black/50">
                            {fee.includedInTotal
                              ? "Sudah termasuk dalam total tagihan"
                              : "Dibagi rata"}
                          </p>
                        </div>
                        <span className="shrink-0">{formatRupiah(fee.amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-5 flex items-center justify-between gap-4 border-t border-black/10 pt-4">
                <span className="text-sm font-bold">Biaya tambahan</span>
                <span className="text-sm font-bold">
                  {formatRupiah(state.bill.additionalFeesTotal)}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-4 text-sm">
                <span>Total sementara</span>
                <span>{formatRupiah(state.bill.calculatedTotal)}</span>
              </div>
              {state.bill.roundingAdjustment !== 0 && (
                <div className="mt-2 flex items-center justify-between gap-4 text-sm">
                  <span>Penyesuaian Pembulatan</span>
                  <span className="font-semibold">
                    {formatSignedRupiah(state.bill.roundingAdjustment)}
                  </span>
                </div>
              )}
              <div className="mt-3 flex items-center justify-between gap-4 rounded-xl bg-[#F2D94E] px-4 py-3">
                <span className="font-extrabold">
                  {state.bill.receiptTotal === null
                    ? "Total tagihan"
                    : "Total pada Struk"}
                </span>
                <span className="text-lg font-extrabold">
                  {formatRupiah(state.bill.total)}
                </span>
              </div>
            </section>

            {storageError && <p role="alert" className="mt-4 text-sm text-red-600">{storageError}</p>}

            {!isSplitting && (
              <button
                type="button"
                onClick={startSplitting}
                className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#F2D94E] text-sm font-extrabold transition hover:bg-[#e8cd42]"
              >
                <i className="bi bi-plus-lg" aria-hidden="true" />
                Bagi Tagihan
              </button>
            )}

            {isSplitting && (
              <section className="mt-8">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold tracking-[0.14em] text-black/45">PEMBAGIAN</p>
                    <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Orang dan pesanan</h1>
                    <p className="mt-1 text-sm text-black/55">Pilih pesanan yang kamu ambil.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[#F4F4F2] px-3 py-2 text-xs font-semibold text-black/60">
                      {state.bill.participants.length} orang
                    </span>
                    <button
                      type="button"
                      onClick={showAddParticipantForm}
                      aria-expanded={isAddingParticipant}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-black/10 bg-white px-4 text-sm font-bold transition hover:border-[#F2D94E]"
                    >
                      <i className="bi bi-plus-lg" aria-hidden="true" />
                      Tambah Orang
                    </button>
                  </div>
                </div>

                {isAddingParticipant && (
                  <form
                    onSubmit={saveParticipant}
                    className="mt-4 flex flex-col gap-3 rounded-2xl border border-black/10 bg-[#F4F4F2] p-4 sm:flex-row sm:items-end"
                  >
                    <label className="min-w-0 flex-1">
                      <span className="mb-1.5 block text-xs font-bold text-black/50">
                        Nama orang
                      </span>
                      <input
                        autoFocus
                        value={newParticipantName}
                        onChange={(event) => {
                          setNewParticipantName(event.target.value);
                          setAddParticipantError(null);
                        }}
                        placeholder="Contoh: Yori"
                        aria-invalid={Boolean(addParticipantError)}
                        className={inputClassName(Boolean(addParticipantError))}
                      />
                      {addParticipantError && (
                        <span className="mt-1 block text-xs text-red-600">
                          {addParticipantError}
                        </span>
                      )}
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="h-10 rounded-xl bg-[#F2D94E] px-4 text-sm font-bold transition hover:bg-[#e8cd42]"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingParticipant(false);
                          setNewParticipantName("");
                          setAddParticipantError(null);
                        }}
                        className="h-10 rounded-xl border border-black/10 bg-white px-4 text-sm font-semibold transition hover:border-black/20"
                      >
                        Batal
                      </button>
                    </div>
                  </form>
                )}

                {people.length > 0 ? (
                  <div
                    role="group"
                    aria-label="Pilih orang"
                    className="mt-5 flex max-w-full gap-3 overflow-x-auto overscroll-x-contain pb-2"
                  >
                    {people.map((participant, index) => {
                      const initial = getParticipantInitials(
                        participant,
                        people,
                      );
                      const isActive =
                        participant.id === activeParticipant?.id;

                      return (
                        <button
                          key={participant.id}
                          id={`person-tab-${participant.id}`}
                          type="button"
                          aria-label={`Pilih ${participant.name || `Orang ${index + 1}`}`}
                          aria-pressed={isActive}
                          aria-controls="person-panel"
                          onClick={() =>
                            setActiveParticipantId(participant.id)
                          }
                          style={{
                            fontSize:
                              initial.length > 4
                                ? "0.5rem"
                                : initial.length > 3
                                  ? "0.6rem"
                                  : initial.length > 2
                                    ? "0.7rem"
                                    : undefined,
                          }}
                          className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border text-xs font-extrabold tracking-[-0.04em] transition ${
                            isActive
                              ? "border-[#F2D94E] bg-[#F2D94E] text-[#171717] shadow-sm"
                              : "border-black/10 bg-white text-black/65 hover:border-[#F2D94E]"
                          }`}
                        >
                          {initial}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-black/55">
                    Tambahkan orang untuk mulai memilih pesanan.
                  </p>
                )}

                {attemptedFinalize && state.bill.participants.length < 2 && (
                  <p className="mt-3 text-sm text-red-600">Tambahkan minimal dua orang untuk membagi tagihan.</p>
                )}

                {attemptedFinalize &&
                  state.bill.participants.some(
                    (participant) => !participant.name.trim(),
                  ) && (
                    <p className="mt-3 text-sm text-red-600">
                      Lengkapi nama setiap orang.
                    </p>
                  )}

                {activeParticipant && (
                  <article
                    id="person-panel"
                    role="region"
                    aria-labelledby={`person-tab-${activeParticipant.id}`}
                    className="mt-5 rounded-2xl border border-black/10 bg-[#F4F4F2] p-4 sm:p-5"
                  >
                    <div className="flex items-start gap-3">
                      <label className="min-w-0 flex-1">
                        <span className="mb-1.5 block text-xs font-bold text-black/50">
                          Orang {activeParticipantIndex + 1}
                        </span>
                        <input
                          value={activeParticipant.name}
                          onChange={(event) =>
                            updateParticipantName(
                              activeParticipant.id,
                              event.target.value,
                            )
                          }
                          aria-invalid={activeNameInvalid}
                          placeholder="Contoh: Andi"
                          className={inputClassName(activeNameInvalid)}
                        />
                        {activeNameInvalid && (
                          <span className="mt-1 block text-xs text-red-600">
                            Nama orang belum diisi.
                          </span>
                        )}
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          removeParticipant(activeParticipant.id)
                        }
                        aria-label={`Hapus orang ${activeParticipantIndex + 1}`}
                        className="mt-6 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-white text-black/60 transition hover:border-red-200 hover:text-red-600"
                      >
                        <i className="bi bi-trash3" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="mt-4 space-y-3">
                      {state.bill.items.map((item) => {
                        const key = String(item.id);
                        const allocation =
                          activeParticipant.allocations[key];
                        const selected = allocation !== undefined;
                        const allocated = allocatedQuantity(
                          state.bill.participants,
                          item.id,
                        );
                        const remaining = item.quantity - allocated;
                        const availableToParticipant =
                          item.quantity -
                          allocatedQuantity(
                            state.bill.participants,
                            item.id,
                            activeParticipant.id,
                          );
                        const invalidQuantity =
                          selected &&
                          (allocation.quantity === null ||
                            allocation.quantity <= 0 ||
                            allocation.quantity > availableToParticipant);

                        return (
                          <div
                            key={item.id}
                            role="group"
                            aria-label={`Pesanan ${item.name}`}
                            tabIndex={0}
                            onClick={(event: MouseEvent<HTMLDivElement>) => {
                              if (
                                event.target instanceof Element &&
                                event.target.closest(
                                  "input, button, select, textarea, label, a",
                                )
                              ) {
                                return;
                              }
                              toggleItem(
                                activeParticipant.id,
                                item.id,
                                !selected,
                              );
                            }}
                            onKeyDown={(
                              event: KeyboardEvent<HTMLDivElement>,
                            ) => {
                              if (
                                event.target !== event.currentTarget ||
                                (event.key !== "Enter" && event.key !== " ")
                              ) {
                                return;
                              }
                              event.preventDefault();
                              toggleItem(
                                activeParticipant.id,
                                item.id,
                                !selected,
                              );
                            }}
                            className="border-t border-black/10 pt-3 first:border-t-0 first:pt-0"
                          >
                            <div className="flex items-start gap-3">
                              <input
                                type="checkbox"
                                checked={selected}
                                disabled={
                                  !selected && availableToParticipant <= 0
                                }
                                onChange={(event) =>
                                  toggleItem(
                                    activeParticipant.id,
                                    item.id,
                                    event.target.checked,
                                  )
                                }
                                aria-label={`${activeParticipant.name || `Orang ${activeParticipantIndex + 1}`} memilih ${item.name}`}
                                className="mt-1 h-5 w-5 shrink-0 accent-[#F2D94E]"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                                  <span className="break-words text-sm font-semibold">
                                    {item.name}
                                  </span>
                                  <span className="text-xs text-black/50">
                                    Jumlah Dipilih {allocated} dari {item.quantity}
                                  </span>
                                </div>
                                {remaining > 0 && (
                                  <p className="mt-1 text-xs text-black/50">
                                    Sisa {remaining} item belum dipilih.
                                  </p>
                                )}
                                <p className="mt-1 text-xs text-black/50">
                                  {item.price !== null
                                    ? `${formatRupiah(item.price)} per item`
                                    : `${formatRupiah(getBillItemTotal(item))} total untuk ${item.quantity} item · dibagi proporsional`}
                                </p>
                                {selected && (
                                  <label className="mt-2 flex w-full min-w-0 flex-nowrap items-center gap-1.5 text-[11px] font-semibold leading-none text-black/60 sm:gap-2 sm:text-xs">
                                    <span className="shrink-0 whitespace-nowrap">
                                      Jumlah dipesan
                                    </span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={allocation.input}
                                      onChange={(event) =>
                                        updateAllocation(
                                          activeParticipant.id,
                                          item.id,
                                          event,
                                        )
                                      }
                                      aria-invalid={invalidQuantity}
                                      aria-label={`Jumlah ${item.name} yang dipilih ${activeParticipant.name || `orang ${activeParticipantIndex + 1}`}`}
                                      className={`${inputClassName(invalidQuantity)} max-w-14 shrink-0 px-2 text-center`}
                                    />
                                    <span className="shrink-0 whitespace-nowrap">
                                      Maksimal {availableToParticipant}
                                    </span>
                                  </label>
                                )}
                                {invalidQuantity && (
                                  <p className="mt-1 text-xs text-red-600">
                                    Masukkan jumlah bulat lebih dari 0 dan tidak
                                    melebihi jumlah yang belum dipilih.
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-black/15 pt-4 text-sm">
                      <span className="text-black/60">
                        Pesanan {formatRupiah(activeParticipantSubtotal)}
                        <span className="mx-1.5">·</span>
                        Biaya tambahan {formatRupiah(activeFeeShare)}
                        {state.bill.roundingAdjustment !== 0 && (
                          <>
                            <span className="mx-1.5">·</span>
                            Penyesuaian{" "}
                            {formatSignedRupiah(activeRoundingShare)}
                          </>
                        )}
                      </span>
                      <span className="font-extrabold">
                        Total Bayar{" "}
                        {formatRupiah(activeParticipantTotal)}
                      </span>
                    </div>
                  </article>
                )}

                {attemptedFinalize &&
                  state.bill.items.some(
                    (item) =>
                      allocatedQuantity(state.bill.participants, item.id) !==
                      item.quantity,
                  ) && (
                    <p className="mt-4 text-sm text-red-600">
                      Masih ada item yang belum dibagikan.
                    </p>
                  )}

                {state.bill.items.every(
                  (item) =>
                    allocatedQuantity(state.bill.participants, item.id) ===
                    item.quantity,
                ) && (
                  <p className="mt-4 text-sm font-semibold text-black/65">
                    Semua pesanan sudah dibagikan.
                  </p>
                )}

                <button
                  type="button"
                  onClick={finalizeSplit}
                  className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#F2D94E] text-sm font-extrabold transition hover:bg-[#e8cd42]"
                >
                  Selesaikan Pembagian
                  <i className="bi bi-arrow-up-right" aria-hidden="true" />
                </button>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
