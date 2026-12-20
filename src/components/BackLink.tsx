import Link from "next/link";

type BackLinkProps = {
  href: string;
  label: string;
};

export default function BackLink({ href, label }: BackLinkProps) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-2 text-sm font-semibold text-black/60 transition-colors duration-200 hover:text-black"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F2D94E] text-[#171717] transition-colors duration-200 group-hover:bg-[#E8CD42]">
        <i className="bi bi-arrow-left" aria-hidden="true" />
      </span>
      {label}
    </Link>
  );
}
