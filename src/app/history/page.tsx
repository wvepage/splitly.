"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import BackLink from "../../components/BackLink";
import { formatRupiah } from "../../lib/bill";
import {
  getHistoryStoreSnapshot,
  getServerHistoryStoreSnapshot,
  parseHistorySnapshot,
  subscribeToHistoryStore,
  type BillHistoryEntry,
} from "../../lib/history";

const allMonthsOption = "all";

function formatHistoryDate(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

function getMonthKey(value: string): string {
  const date = new Date(value);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function getMonthOptions(entries: BillHistoryEntry[]): string[] {
  if (entries.length === 0) return [];

  const monthIndexes = entries.map((entry) => {
    const date = new Date(entry.completedAt);
    return date.getUTCFullYear() * 12 + date.getUTCMonth();
  });
  const latestMonth = monthIndexes.reduce(
    (latest, month) => Math.max(latest, month),
    Number.NEGATIVE_INFINITY,
  );
  const earliestMonth = monthIndexes.reduce(
    (earliest, month) => Math.min(earliest, month),
    Number.POSITIVE_INFINITY,
  );

  return Array.from(
    { length: latestMonth - earliestMonth + 1 },
    (_, index) => {
      const monthIndex = latestMonth - index;
      const year = Math.floor(monthIndex / 12);
      const month = (monthIndex % 12) + 1;
      return `${year}-${String(month).padStart(2, "0")}`;
    },
  );
}

export default function HistoryPage() {
  const [selectedMonth, setSelectedMonth] = useState(allMonthsOption);
  const snapshot = useSyncExternalStore(
    subscribeToHistoryStore,
    getHistoryStoreSnapshot,
    getServerHistoryStoreSnapshot,
  );
  const { entries, error } = parseHistorySnapshot(snapshot);
  const sortedEntries = [...entries].sort(
    (first, second) =>
      Date.parse(second.completedAt) - Date.parse(first.completedAt),
  );
  const monthOptions = getMonthOptions(sortedEntries);
  const visibleEntries =
    selectedMonth === allMonthsOption
      ? sortedEntries
      : sortedEntries.filter(
          (entry) => getMonthKey(entry.completedAt) === selectedMonth,
        );

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white text-[#171717]">
      <main className="mx-auto w-full max-w-5xl px-5 py-10 sm:px-8 sm:py-14">
        <BackLink href="/" label="Kembali ke Beranda" />
        <h1 className="text-3xl font-extrabold">Riwayat</h1>
        <p className="mt-2 text-sm text-black/55">
          Pembagian tagihan yang sudah selesai.
        </p>

        {snapshot === null && (
          <p className="mt-6 text-sm text-black/60">Memuat Riwayat...</p>
        )}

        {error && (
          <p role="alert" className="mt-6 text-sm text-red-600">
            {error}
          </p>
        )}

        {snapshot !== null && !error && entries.length === 0 && (
          <div className="mt-6 rounded-3xl border border-black/10 bg-[#F4F4F2] p-6">
            <p className="text-sm text-black/60">
              Belum ada tagihan yang tersimpan.
            </p>
          </div>
        )}

        {snapshot !== null && !error && entries.length > 0 && (
          <label className="mt-6 block w-full max-w-xs">
            <span className="mb-1.5 block text-xs font-bold text-black/50">
              Filter bulan
            </span>
            <select
              value={selectedMonth}
              onChange={(event) => setSelectedMonth(event.target.value)}
              className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm font-semibold outline-none transition focus:border-[#F2D94E] focus:ring-2 focus:ring-[#F2D94E]/30"
            >
              <option value={allMonthsOption}>Semua Bulan</option>
              {monthOptions.map((month) => (
                <option key={month} value={month}>
                  {getMonthLabel(month)}
                </option>
              ))}
            </select>
          </label>
        )}

        {snapshot !== null &&
          !error &&
          entries.length > 0 &&
          visibleEntries.length === 0 && (
            <div className="mt-6 rounded-3xl border border-black/10 bg-[#F4F4F2] p-6">
              <p className="text-sm text-black/60">
                Tidak ada riwayat pada bulan ini.
              </p>
              <button
                type="button"
                onClick={() => setSelectedMonth(allMonthsOption)}
                className="mt-3 text-sm font-bold text-[#171717] underline decoration-[#F2D94E] decoration-2 underline-offset-4"
              >
                Lihat Semua Bulan
              </button>
            </div>
          )}

        <div className="mt-6 space-y-4">
          {visibleEntries.map((entry) => (
            <Link
              key={entry.id}
              href={`/history/${encodeURIComponent(entry.id)}`}
              className="block rounded-3xl border border-black/10 bg-[#F4F4F2] p-5 shadow-[0_8px_24px_rgba(0,0,0,0.04)] transition hover:border-[#F2D94E] hover:shadow-[0_12px_30px_rgba(0,0,0,0.08)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2D94E] sm:p-6"
            >
              <article>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words text-xl font-extrabold">
                      {entry.splitName}
                    </h2>
                    <p className="mt-3 text-xs font-semibold text-black/50">
                      Total Tagihan
                    </p>
                    <p className="mt-0.5 text-2xl font-extrabold">
                      {formatRupiah(entry.total)}
                    </p>
                    <p className="mt-2 text-sm text-black/55">
                      {entry.participantCount} orang ·{" "}
                      {formatHistoryDate(entry.completedAt)}
                    </p>
                  </div>
                  <i
                    className="bi bi-arrow-up-right mt-1 shrink-0 text-black/45"
                    aria-hidden="true"
                  />
                </div>
              </article>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
