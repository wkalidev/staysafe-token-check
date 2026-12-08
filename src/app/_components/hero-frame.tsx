import Image from "next/image";

/**
 * Full-bleed hero with the background photo. Wraps the hero text and the input only;
 * results render below it on the plain page background.
 * The backdrop reaches up behind the site header (height --header-h) so the photo starts at the top.
 */
export function HeroFrame({ hero, children }: { hero: React.ReactNode; children: React.ReactNode }) {
  return (
    // overflow-x-clip: the input's glow reaches past the edges and made phones scroll sideways. Clip, unlike
    // hidden, keeps the glow visible above and below.
    <section className="relative isolate overflow-x-clip">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[calc(-1*var(--header-h))] -z-10 overflow-hidden">
        {/* Ken Burns drift on a wrapper (transform only); the overlay stays still on top. */}
        <div className="ken-burns absolute inset-0">
          {/* Decorative: alt="" keeps it out of the accessibility tree. */}
          <Image
            src="/bg/hero.jpg"
            alt=""
            fill
            preload
            fetchPriority="high"
            sizes="100vw"
            className="object-cover"
            style={{ objectPosition: "30% 20%" }}
          />
        </div>
        <div className="hero-overlay absolute inset-0" />
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 pb-10 pt-4 sm:px-6">
        {hero}
        {children}
      </div>
    </section>
  );
}
