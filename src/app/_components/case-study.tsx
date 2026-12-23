import { FAKE_POOLS_CASE, FAKE_POOLS_POST_URL } from "@/lib/ui/content";

/** One real before and after, near the top: what fake pools did to USDC's liquidity figure. */
export function CaseStudy() {
  const { before, after } = FAKE_POOLS_CASE;
  return (
    <section aria-labelledby="case-title" className="flex flex-col gap-4 border-y border-border py-5">
      <h2 id="case-title" className="text-sm font-semibold">
        Why we remove fake pools
      </h2>
      <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
        <p className="text-sm text-muted">
          USDC showed <strong className="display block py-1 text-5xl text-danger">{before}</strong> of liquidity.
        </p>{" "}
        <p className="text-sm text-muted">
          After removing fake pools: <strong className="display block py-1 text-5xl text-ok">{after}</strong>
        </p>
      </div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-xs text-muted">
        <span>Measured here in December 2026. Data by CoinGecko API.</span>{" "}
        <a
          href={FAKE_POOLS_POST_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm text-foreground underline decoration-border underline-offset-4 transition-colors hover:text-ok hover:decoration-ok"
        >
          Read how 19 of its top 20 pools were fake<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </section>
  );
}
