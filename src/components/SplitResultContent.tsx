"use client";

import { useState } from "react";
import BackLink from "./BackLink";
import { formatRupiah, formatSignedRupiah } from "../lib/bill";
import type { BillResultSummary } from "../lib/history";
import { getParticipantInitials } from "../lib/participants";

type SplitResultContentProps = {
  result: BillResultSummary;
  backHref: string;
  backLabel: string;
  hasStickyAction?: boolean;
};

export default function SplitResultContent({
  result,
  backHref,
  backLabel,
  hasStickyAction = false,
}: SplitResultContentProps) {
  const [expandedPeople, setExpandedPeople] = useState<Set<number>>(
    () => new Set(),
  );

  return (
    <main
      className={`mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-14 ${
        hasStickyAction ? "pb-36 sm:pb-36" : ""
      }`}
    >
      <BackLink href={backHref} label={backLabel} />

      <section className="mt-6 rounded-3xl border border-black/10 bg-[#F4F4F2] p-4 shadow-[0_10px_30px_rgba(0,0,0,0.05)] sm:p-5">
        <div className="flex items-center gap-2">
          <p className="text-xs font-bold tracking-[0.16em] text-black/45">
            HASIL PEMBAGIAN
          </p>
          <span className="rounded-full bg-[#F2D94E] px-2.5 py-1 text-[11px] font-bold">
            Selesai
          </span>
        </div>
        <h1 className="mt-2 break-words text-lg font-extrabold tracking-tight sm:text-xl">
          {result.splitName}
        </h1>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:mt-4 sm:gap-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-black/50">
              Total Tagihan · {result.participantCount} orang
            </p>
            <p className="mt-1 text-xl font-extrabold tracking-tight sm:text-2xl">
              {formatRupiah(result.total)}
            </p>
          </div>
          <div className="min-w-0 border-l border-black/10 pl-3 sm:pl-6">
            <p className="text-xs font-semibold text-black/50">
              Biaya Tambahan
            </p>
            <p className="mt-1 text-lg font-bold sm:text-xl">
              {formatRupiah(result.additionalFeesTotal)}
            </p>
          </div>
        </div>
      </section>

      <section className="mt-8">
        <div>
          <p className="text-xs font-bold tracking-[0.14em] text-black/45">
            RINCIAN
          </p>
          <h2 className="mt-1 text-xl font-extrabold">Rincian Orang</h2>
        </div>

        <div className="mt-4 columns-1 gap-4 md:columns-2 lg:columns-3">
          {result.participants.map((participant) => {
            const isExpanded = expandedPeople.has(participant.id);
            const detailId = `person-result-${participant.id}`;
            const initials = getParticipantInitials(
              participant,
              result.participants,
            );

            return (
              <article
                key={participant.id}
                className="mb-4 inline-block w-full break-inside-avoid align-top overflow-hidden rounded-2xl border border-black/10 bg-white shadow-[0_8px_24px_rgba(0,0,0,0.04)]"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={detailId}
                  onClick={() =>
                    setExpandedPeople((current) => {
                      const next = new Set(current);
                      if (next.has(participant.id)) {
                        next.delete(participant.id);
                      } else {
                        next.add(participant.id);
                      }
                      return next;
                    })
                  }
                  className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-[#FFFDF1]"
                >
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F2D94E] text-xs font-extrabold tracking-[-0.04em]"
                    style={{
                      fontSize: initials.length > 4 ? "0.5rem" : undefined,
                    }}
                  >
                    {initials}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-extrabold">
                      {participant.name || "Orang"}
                    </span>
                    <span className="mt-1 block text-xs text-black/50">
                      Total Bayar
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-extrabold">
                      {formatRupiah(participant.total)}
                    </span>
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-black/50">
                      {isExpanded ? "Tutup" : "Detail"}
                      <i
                        className={`bi ${isExpanded ? "bi-chevron-up" : "bi-chevron-down"}`}
                        aria-hidden="true"
                      />
                    </span>
                  </span>
                </button>

                <div
                  id={detailId}
                  hidden={!isExpanded}
                  className="border-t border-black/10 bg-[#F4F4F2] p-4"
                >
                  <p className="text-xs font-bold tracking-[0.1em] text-black/45">
                    PESANAN
                  </p>
                  <div className="mt-2 divide-y divide-black/10">
                    {participant.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-3 py-2 first:pt-0"
                      >
                        <div className="min-w-0">
                          <p className="break-words text-sm font-semibold">
                            {item.name}
                          </p>
                          <p className="mt-0.5 text-xs text-black/50">
                            {item.unitPrice === null
                              ? `${item.quantity} item · dibagi proporsional`
                              : `${item.quantity} × ${formatRupiah(item.unitPrice)}`}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold">
                          {formatRupiah(item.total)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 space-y-2 border-t border-dashed border-black/20 pt-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <span>Subtotal pesanan</span>
                      <span>{formatRupiah(participant.itemsSubtotal)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Biaya tambahan</span>
                      <span>
                        {formatRupiah(participant.additionalFeeShare)}
                      </span>
                    </div>
                    {participant.roundingAdjustment !== 0 && (
                      <div className="flex justify-between gap-3">
                        <span>Penyesuaian pembulatan</span>
                        <span>
                          {formatSignedRupiah(participant.roundingAdjustment)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between gap-3 border-t border-black/10 pt-2 font-extrabold">
                      <span>Total Bayar</span>
                      <span>{formatRupiah(participant.total)}</span>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
