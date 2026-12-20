"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import BackLink from "../../../components/BackLink";
import SplitResultContent from "../../../components/SplitResultContent";
import {
  billStorageKey,
  getBillStoreSnapshot,
  getServerBillStoreSnapshot,
  parseBillSnapshot,
  subscribeToBillStore,
  type SavedBill,
} from "../../../lib/bill";
import {
  createBillHistoryEntry,
  getBillResultSummary,
  saveHistoryEntry,
} from "../../../lib/history";

type ResultPageState =
  | { status: "loading" }
  | { status: "ready"; bill: SavedBill }
  | { status: "error"; message: string };

function getResultPageState(snapshot: string | null): ResultPageState {
  if (snapshot === null) return { status: "loading" };

  const parsed = parseBillSnapshot(snapshot);
  if (parsed.error) return { status: "error", message: parsed.error };
  if (!parsed.bill?.finalized) {
    return {
      status: "error",
      message: "Selesaikan pembagian dulu untuk melihat hasilnya.",
    };
  }

  return { status: "ready", bill: parsed.bill };
}

export default function SplitResultPage() {
  const router = useRouter();
  const snapshot = useSyncExternalStore(
    subscribeToBillStore,
    getBillStoreSnapshot,
    getServerBillStoreSnapshot,
  );
  const state = getResultPageState(snapshot);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveInProgress = useRef(false);

  function finishAndSave() {
    if (state.status !== "ready" || saveInProgress.current) return;

    saveInProgress.current = true;
    setIsSaving(true);
    setSaveError(null);

    try {
      const historyId = state.bill.historyId ?? crypto.randomUUID();
      const billWithHistoryId = { ...state.bill, historyId };
      const historyEntry = createBillHistoryEntry(
        billWithHistoryId,
        historyId,
        new Date().toISOString(),
      );
      const distributedTotal = historyEntry.participants.reduce(
        (total, participant) => total + participant.total,
        0,
      );

      if (distributedTotal !== historyEntry.total) {
        saveInProgress.current = false;
        setIsSaving(false);
        setSaveError(
          "Total pembayaran belum sesuai dengan tagihan. Periksa kembali pembagian.",
        );
        return;
      }

      sessionStorage.setItem(
        billStorageKey,
        JSON.stringify(billWithHistoryId),
      );
      saveHistoryEntry(historyEntry);
      router.push("/");
    } catch {
      saveInProgress.current = false;
      setIsSaving(false);
      setSaveError("Riwayat belum bisa disimpan. Silakan coba lagi.");
    }
  }

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white text-[#171717]">
      {state.status === "loading" && (
        <main className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
          <BackLink href="/split" label="Kembali ke pembagian" />
          <p className="mt-8 text-sm text-black/60">Memuat hasil...</p>
        </main>
      )}

      {state.status === "error" && (
        <main className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
          <BackLink href="/split" label="Kembali ke pembagian" />
          <section className="mt-6 rounded-3xl border border-black/10 bg-[#F4F4F2] p-6">
            <h1 className="text-2xl font-extrabold">Hasil Pembagian</h1>
            <p role="alert" className="mt-2 text-sm text-black/60">
              {state.message}
            </p>
          </section>
        </main>
      )}

      {state.status === "ready" && (
        <>
          <SplitResultContent
            result={getBillResultSummary(state.bill)}
            backHref="/split"
            backLabel="Kembali ke pembagian"
            hasStickyAction
          />
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-black/10 bg-white/95 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-[0_-8px_24px_rgba(0,0,0,0.06)] backdrop-blur">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              {saveError && (
                <p role="alert" className="text-sm text-red-600">
                  {saveError}
                </p>
              )}
              <button
                type="button"
                onClick={finishAndSave}
                disabled={isSaving}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#F2D94E] px-6 text-sm font-extrabold transition hover:bg-[#E8CD42] disabled:cursor-wait disabled:opacity-70 sm:ml-auto sm:w-auto"
              >
                {isSaving ? "Menyimpan..." : "Selesai"}
                {!isSaving && (
                  <i className="bi bi-check2" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
