import { LampLight } from "./hero-lights";

/**
 * The top of the page: the headline on the left, the radar on the right, the mint input under the headline.
 * Asymmetric on purpose. On a phone the radar shrinks to a small dial beside the headline.
 *
 * Rendered by the page on the server, so the headline paints with the first HTML. `children` are grid items placed
 * by the checker itself (the form cell, then the result row): Suspense adds no element, so they land in this grid.
 */
// From 1024 to 1279px the side rails leave the center column narrow, so the form takes its full width under the
// headline instead of sharing it with the radar (the input was down to about 100px at 1024px).
export const FORM_CELL = "col-span-2 min-w-0 sm:col-span-1 lg:col-span-2 xl:col-span-1";
export const RESULT_ROW = "col-span-2 mt-5 min-w-0";

export function SearchCard({ hero, radar, children }: { hero: React.ReactNode; radar: React.ReactNode; children: React.ReactNode }) {
  return (
    <section
      id="check"
      aria-label="Check a token"
      className="relative isolate grid scroll-mt-6 grid-cols-[minmax(0,1fr)_5rem] gap-x-4 gap-y-7 sm:grid-cols-[minmax(0,1fr)_12rem] sm:gap-x-8 xl:grid-cols-[minmax(0,1fr)_18rem]"
    >
      <LampLight />
      <div className="min-w-0">{hero}</div>
      <div className="col-start-2 row-start-1 self-start pt-1 sm:row-span-2 sm:self-center sm:pt-0 lg:row-span-1 xl:row-span-2">{radar}</div>
      {children}
    </section>
  );
}
