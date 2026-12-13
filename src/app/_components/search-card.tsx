/**
 * The search card at the top of the center column: the hero text and the mint input. No photo (it was the page's
 * largest paint on phones); the animated page background and the card's glow carry the look.
 */
export function SearchCard({ hero, children }: { hero: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id="check" aria-label="Check a token" className="search-card relative isolate scroll-mt-6 overflow-hidden rounded-2xl border border-border/80 bg-surface/75 p-5 backdrop-blur-sm sm:p-7">
      <div aria-hidden="true" className="search-card-glow pointer-events-none absolute inset-0 -z-10" />
      <div className="flex flex-col gap-6">
        {hero}
        {children}
      </div>
    </section>
  );
}
