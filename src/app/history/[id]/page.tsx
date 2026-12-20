"use client";

import { useParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import BackLink from "../../../components/BackLink";
import SplitResultContent from "../../../components/SplitResultContent";
import {
  getHistoryStoreSnapshot,
  getServerHistoryStoreSnapshot,
  parseHistorySnapshot,
  subscribeToHistoryStore,
} from "../../../lib/history";

export default function HistoryDetailPage() {
  const { id } = useParams<{ id: string }>();
  const snapshot = useSyncExternalStore(
    subscribeToHistoryStore,
    getHistoryStoreSnapshot,
    getServerHistoryStoreSnapshot,
  );
  const { entries, error } = parseHistorySnapshot(snapshot);
  const entry = entries.find((candidate) => candidate.id === id);

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white text-[#171717]">
      {snapshot === null ? (
        <main className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
          <BackLink href="/history" label="Kembali ke Riwayat" />
          <p className="mt-8 text-sm text-black/60">Memuat Riwayat...</p>
        </main>
      ) : error ? (
        <main className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
          <BackLink href="/history" label="Kembali ke Riwayat" />
          <p role="alert" className="mt-6 text-sm text-red-600">
            {error}
          </p>
        </main>
      ) : entry ? (
        <SplitResultContent
          result={entry}
          backHref="/history"
          backLabel="Kembali ke Riwayat"
        />
      ) : (
        <main className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
          <BackLink href="/history" label="Kembali ke Riwayat" />
          <p role="alert" className="mt-6 text-sm text-black/60">
            Riwayat ini tidak ditemukan.
          </p>
        </main>
      )}
    </div>
  );
}
