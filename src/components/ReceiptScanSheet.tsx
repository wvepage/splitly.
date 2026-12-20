"use client";

import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type MouseEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  isSupportedReceiptImageType,
  maxReceiptImageSizeBytes,
  parseReceiptScanResult,
  setReceiptScanDraft,
} from "../lib/receipt-scan";

type ReceiptScanSheetProps = {
  onClose: () => void;
};

const maxReceiptImageSizeLabel = "10 MB";

export default function ReceiptScanSheet({
  onClose,
}: ReceiptScanSheetProps) {
  const router = useRouter();
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const activeRequestRef = useRef<AbortController | null>(null);
  const isProcessingRef = useRef(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      activeRequestRef.current?.abort();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function clearSelectedPhoto() {
    setFile(null);
    setError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    if (galleryInputRef.current) galleryInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
  }

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    if (!isSupportedReceiptImageType(selectedFile.type)) {
      clearSelectedPhoto();
      setError("Format foto tidak didukung. Pilih foto JPEG, PNG, atau WebP.");
      return;
    }
    if (selectedFile.size > maxReceiptImageSizeBytes) {
      clearSelectedPhoto();
      setError(`Ukuran foto melebihi batas ${maxReceiptImageSizeLabel}.`);
      return;
    }

    setError(null);
    setFile(selectedFile);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(selectedFile));
  }

  async function continueWithPhoto() {
    if (!file || isProcessingRef.current) return;

    isProcessingRef.current = true;
    setIsProcessing(true);
    setError(null);

    const controller = new AbortController();
    activeRequestRef.current = controller;

    try {
      const body = new FormData();
      body.append("image", file);
      const response = await fetch("/api/receipt/scan", {
        method: "POST",
        body,
        signal: controller.signal,
      });
      const responseBody: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        setError(
          isRecord(responseBody) && typeof responseBody.error === "string"
            ? responseBody.error
            : "Foto struk belum bisa diproses. Silakan coba lagi.",
        );
        return;
      }

      const result = parseReceiptScanResult(responseBody);
      if (!result) {
        setError("Rincian struk belum terbaca. Coba foto yang lebih jelas.");
        return;
      }

      try {
        setReceiptScanDraft({
          items: result.items.map((item, index) => ({
            ...item,
            id: index + 1,
          })),
          fees: result.fees.map((fee, index) => ({
            ...fee,
            id: index + 1,
          })),
          ocrLines: result.ocrLines,
          transaction: result.transaction,
          totals: result.totals,
          totalsReviewFields: result.totalsReviewFields,
          totalsSourceLineIds: result.totalsSourceLineIds,
          receiptTotal: result.totals.total,
          discounts: result.discounts,
          warnings: result.warnings,
        });
      } catch {
        setError("Hasil identifikasi tidak dapat disimpan. Coba proses kembali.");
        return;
      }
      router.push("/manual");
    } catch {
      if (!controller.signal.aborted) {
        setError(
          "Terjadi gangguan saat memproses foto. Periksa koneksi lalu coba lagi.",
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        activeRequestRef.current = null;
        isProcessingRef.current = false;
        setIsProcessing(false);
      }
    }
  }

  function handleBackdropClick(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) {
      onClose();
    }
  }

  return (
    <div
      className="receipt-sheet-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:p-6"
      onMouseDown={handleBackdropClick}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-scan-title"
        className="receipt-sheet-panel relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-[0_-16px_50px_rgba(0,0,0,0.18)] sm:rounded-3xl sm:px-7 sm:pt-7 sm:pb-7"
      >
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Tutup pindai struk"
          className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white text-black/60 transition hover:bg-[#F4F4F2] hover:text-black sm:top-5 sm:right-5"
        >
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>

        <header className="pr-12">
          <p className="text-sm font-semibold text-black/50">Pindai Struk</p>
          <h2
            id="receipt-scan-title"
            className="mt-1 text-2xl font-extrabold tracking-tight"
          >
            {isProcessing
              ? "Mengenali isi struk"
              : file
                ? "Periksa foto struk"
                : "Pilih sumber foto"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-black/55">
            {isProcessing
              ? "Sedang membaca item dan total pada struk."
              : "Foto struk akan membantu mengisi daftar pesanan."}
          </p>
        </header>

        <input
          ref={galleryInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handlePhotoChange}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="hidden"
          onChange={handlePhotoChange}
        />

        {previewUrl ? (
          <div className="mt-5">
            <div className="flex min-h-56 max-h-[46dvh] items-center justify-center overflow-hidden rounded-2xl border border-black/10 bg-[#F4F4F2] p-2 sm:min-h-72">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Preview foto struk"
                className="max-h-[44dvh] max-w-full object-contain"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 break-all text-xs text-black/50">
                {file?.name} · {formatFileSize(file?.size ?? 0)}
              </p>
              <button
                type="button"
                onClick={clearSelectedPhoto}
                disabled={isProcessing}
                className="rounded-lg px-3 py-2 text-sm font-bold text-black/60 transition hover:bg-[#F4F4F2] hover:text-black disabled:opacity-50"
              >
                Hapus Foto
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex min-h-24 items-center gap-4 rounded-2xl border border-black/10 bg-white p-4 text-left shadow-[0_8px_24px_rgba(0,0,0,0.04)] transition hover:-translate-y-0.5 hover:border-[#F2D94E] hover:bg-[#FFFDF1]"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#F2D94E]">
                <i className="bi bi-camera text-xl" aria-hidden="true" />
              </span>
              <span>
                <span className="block font-extrabold">Ambil Foto</span>
                <span className="mt-1 block text-xs text-black/50">
                  Gunakan kamera perangkat
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="flex min-h-24 items-center gap-4 rounded-2xl border border-black/10 bg-[#F4F4F2] p-4 text-left shadow-[0_8px_24px_rgba(0,0,0,0.04)] transition hover:-translate-y-0.5 hover:border-[#F2D94E] hover:bg-[#FFFDF1]"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white">
                <i className="bi bi-image text-xl" aria-hidden="true" />
              </span>
              <span>
                <span className="block font-extrabold">
                  Pilih dari Perangkat
                </span>
                <span className="mt-1 block text-xs text-black/50">
                  JPEG, PNG, atau WebP · maks. {maxReceiptImageSizeLabel}
                </span>
              </span>
            </button>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {isProcessing && (
          <div
            role="status"
            aria-live="polite"
            className="mt-5 flex items-center gap-3 rounded-xl bg-[#F4F4F2] px-4 py-3 text-sm font-semibold"
          >
            <i
              className="bi bi-arrow-repeat animate-spin text-lg"
              aria-hidden="true"
            />
            Sedang mengenali rincian struk...
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          {file && (
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              disabled={isProcessing}
              className="rounded-xl border border-black/10 bg-white px-5 py-3 text-sm font-bold transition hover:border-black/20 disabled:opacity-50"
            >
              Ganti Foto
            </button>
          )}
          {file && (
            <button
              type="button"
              onClick={continueWithPhoto}
              disabled={isProcessing}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#F2D94E] px-5 py-3 text-sm font-extrabold transition hover:bg-[#E8CD42] disabled:cursor-wait disabled:opacity-60"
            >
              {isProcessing ? "Memproses..." : "Lanjutkan"}
              {!isProcessing && (
                <i className="bi bi-arrow-up-right" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function formatFileSize(size: number): string {
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
