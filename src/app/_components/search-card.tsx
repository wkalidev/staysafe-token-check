/**
 * The top of the page: the headline on the left, the radar on the right, the mint input under the headline.
 * Asymmetric on purpose. On a phone the radar shrinks to a small dial beside the headline.
 */
export function SearchCard({ hero, radar, children }: { hero: React.ReactNode; radar: React.ReactNode; children: React.ReactNode }) {
  return (
    <section
      id="check"
      aria-label="Check a token"
      className="grid scroll-mt-6 grid-cols-[minmax(0,1fr)_5rem] gap-x-4 gap-y-7 sm:grid-cols-[minmax(0,1fr)_12rem] sm:gap-x-8 xl:grid-cols-[minmax(0,1fr)_16rem]"
    >
      <div className="min-w-0">{hero}</div>
      <div className="col-start-2 row-start-1 self-start pt-1 sm:row-span-2 sm:self-center sm:pt-0">{radar}</div>
      <div className="col-span-2 min-w-0 sm:col-span-1">{children}</div>
    </section>
  );
}
