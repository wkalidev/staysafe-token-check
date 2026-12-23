import Link from "next/link";
import { WK_MARK } from "@/lib/ui/brand-mark";

/** The mark with the site's name next to it, at the top of every page. */
export function SiteBrand() {
  return (
    <div className="flex items-center gap-3">
      <BrandLogo />
      {/* Two blocks on screen; the space keeps the words apart when they are read as one line. */}
      <p>
        <span className="display block text-2xl">Stay Safe</span>{" "}
        <span className="block text-xs text-muted">Token check · Solana</span>
      </p>
    </div>
  );
}

/** The "{wk}" mark as inline SVG (no font needed) with "wkalidev" in mono underneath. Links home. */
function BrandLogo() {
  return (
    <Link href="/" aria-label="wkalidev, Stay Safe Token Check home" className="group inline-flex flex-col items-center gap-0.5">
      <svg
        viewBox={WK_MARK.viewBox}
        className="size-8 text-ok transition-transform duration-150 motion-safe:group-hover:-rotate-3"
        fill="none"
        stroke="currentColor"
        strokeWidth={WK_MARK.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {WK_MARK.paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
      <span aria-hidden="true" className="font-mono text-[10px] leading-none tracking-wider text-muted">
        wkalidev
      </span>
    </Link>
  );
}
