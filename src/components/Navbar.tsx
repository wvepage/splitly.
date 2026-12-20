import Link from "next/link";

export default function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-black/5 bg-white">
      <nav
        className="mx-auto flex h-20 w-full max-w-6xl items-center justify-between px-5 sm:px-8"
        aria-label="Navigasi utama"
      >
        <Link
          href="/"
          className="text-[1.75rem] font-extrabold leading-9 tracking-[-0.06em] sm:text-3xl"
        >
          splitly<span className="text-[#F2D94E]">.</span>
        </Link>
        <Link
          href="/history"
          className="rounded-full border border-black/10 bg-[#F2D94E] px-5 py-2.5 text-sm font-semibold text-[#171717] shadow-sm transition-colors duration-200 hover:bg-[#E8CD42]"
        >
          Riwayat
        </Link>
      </nav>
    </header>
  );
}
