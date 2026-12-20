"use client";

import Link from "next/link";
import { useState } from "react";
import ReceiptScanSheet from "../components/ReceiptScanSheet";

export default function Home() {
  const [isScanSheetOpen, setIsScanSheetOpen] = useState(false);

  return (
    <div className="min-h-[calc(100vh-5rem)] bg-white text-[#171717]">
      <main className="mx-auto grid min-h-[calc(100vh-80px)] w-full max-w-6xl content-start items-center gap-6 px-5 pt-8 pb-12 sm:px-8 sm:pt-12 sm:pb-12 lg:grid-cols-[1.05fr_0.95fr] lg:content-center lg:gap-12 lg:py-16">
        <section className="order-2 max-w-xl lg:order-1">
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.04em] sm:text-5xl lg:text-6xl">
            Bagi tagihan,{" "}
            <span className="underline decoration-[#F2D94E] decoration-8 underline-offset-4">
              tanpa ribet.
            </span>
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-black/65 sm:text-lg">
            Pindai struk atau masukkan pesanan secara manual, lalu hitung bagian
            masing-masing dengan mudah.
          </p>

          <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => setIsScanSheetOpen(true)}
              aria-haspopup="dialog"
              className="group flex min-h-44 min-w-0 w-full flex-col items-start rounded-2xl border border-black/10 bg-white p-3 text-left shadow-[0_10px_30px_rgba(0,0,0,0.06)] transition duration-200 hover:-translate-y-1 hover:border-[#F2D94E] hover:shadow-[0_16px_36px_rgba(0,0,0,0.10)] sm:p-5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F2D94E] sm:h-11 sm:w-11">
                <i className="bi bi-camera text-lg sm:text-xl" aria-hidden="true" />
              </span>
              <span className="mt-4 text-sm font-bold sm:mt-5 sm:text-base">
                Pindai Struk
              </span>
              <span className="mt-1 text-xs leading-4 text-black/55 sm:text-sm sm:leading-5">
                Foto struk langsung atau unggah gambar.
              </span>
              <span className="mt-auto flex items-center gap-1 pt-4 text-xs font-bold sm:gap-1.5 sm:text-sm">
                Mulai pindai
                <i className="bi bi-arrow-up-right text-sm sm:text-base" aria-hidden="true" />
              </span>
            </button>

            <Link
              href="/manual"
              className="group flex min-h-44 min-w-0 flex-col items-start rounded-2xl border border-black/10 bg-[#F4F4F2] p-3 text-left shadow-[0_10px_30px_rgba(0,0,0,0.06)] transition duration-200 hover:-translate-y-1 hover:border-[#F2D94E] hover:shadow-[0_16px_36px_rgba(0,0,0,0.10)] sm:p-5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white sm:h-11 sm:w-11">
                <i className="bi bi-pencil-square text-lg sm:text-xl" aria-hidden="true" />
              </span>
              <span className="mt-4 text-sm font-bold sm:mt-5 sm:text-base">
                Input Manual
              </span>
              <span className="mt-1 text-xs leading-4 text-black/55 sm:text-sm sm:leading-5">
                Masukkan daftar pesanan sendiri.
              </span>
              <span className="mt-auto flex items-center gap-1 pt-4 text-xs font-bold sm:gap-1.5 sm:text-sm">
                Isi tagihan
                <i className="bi bi-arrow-up-right text-sm sm:text-base" aria-hidden="true" />
              </span>
            </Link>
          </div>
        </section>

        <aside
          className="order-1 flex min-h-0 items-center justify-center lg:order-2 lg:min-h-[430px]"
          aria-label="Ilustrasi pembagian tagihan"
        >
          <div className="receipt-float" aria-hidden="true">
            <div className="receipt-paper">
              <div className="receipt-content">
                <div className="receipt-mark receipt-mark--wide" />
                <div className="receipt-line receipt-line--long" />
                <div className="receipt-line receipt-line--medium" />
                <div className="receipt-mark receipt-mark--short" />
                <div className="receipt-line receipt-line--long" />
                <div className="receipt-divider" />
                <div className="receipt-mark receipt-mark--medium" />
                <div className="receipt-line receipt-line--medium" />
                <div className="receipt-line receipt-line--long" />
                <div className="receipt-line receipt-line--short" />
                <div className="receipt-divider" />
                <div className="receipt-line receipt-line--long" />
                <div className="receipt-mark receipt-mark--short" />
              </div>
            </div>
          </div>
        </aside>
      </main>
      {isScanSheetOpen && (
        <ReceiptScanSheet onClose={() => setIsScanSheetOpen(false)} />
      )}
    </div>
  );
}
