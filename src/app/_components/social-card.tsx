import { ImageResponse } from "next/og";
import { ATTRIBUTION } from "@/lib/api/check";
import { BRAND, WK_MARK } from "@/lib/ui/brand-mark";
import { HERO } from "@/lib/ui/content";

// Shared by opengraph-image and twitter-image. Static text only, rendered at build time.
// Uses the font bundled with next/og (no font file fetched at build or request time); the "{wk}" mark is paths.

export const SOCIAL_CARD_SIZE = { width: 1200, height: 630 };
export const SOCIAL_CARD_ALT = `${HERO.title}: a read-only risk check for Solana tokens.`;
export const SOCIAL_CARD_SUBLINE = "Paste a mint. See what the dev can still do. Before you buy.";
export const SOCIAL_CARD_FOOTER = `${ATTRIBUTION} · read only, no wallet connection`;

const MUTED = "#9aa39d";
const GRID = "rgba(255,255,255,0.045)";

export function socialCard() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 80px",
          backgroundColor: BRAND.ink,
          backgroundImage: `radial-gradient(circle at 12% 0%, rgba(184,244,0,0.10), transparent 45%), linear-gradient(${GRID} 1px, transparent 1px), linear-gradient(90deg, ${GRID} 1px, transparent 1px)`,
          backgroundSize: "100% 100%, 40px 40px, 40px 40px",
          color: "#eef1ee",
        }}
      >
        <svg width={88} height={88} viewBox={WK_MARK.viewBox} style={{ marginLeft: -6 }}>
          <g
            fill="none"
            stroke={BRAND.lime}
            strokeWidth={WK_MARK.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {WK_MARK.paths.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
        </svg>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 26, letterSpacing: 5, color: BRAND.lime }}>{HERO.eyebrow}</div>
          <div style={{ fontSize: 92, lineHeight: 1.05, letterSpacing: -2, marginTop: 20 }}>{HERO.title}</div>
          <div style={{ fontSize: 36, lineHeight: 1.3, color: MUTED, marginTop: 24, maxWidth: 1040 }}>
            {SOCIAL_CARD_SUBLINE}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            borderTop: "1px solid rgba(255,255,255,0.12)",
            paddingTop: 24,
            fontSize: 24,
            color: MUTED,
          }}
        >
          {SOCIAL_CARD_FOOTER}
        </div>
      </div>
    ),
    SOCIAL_CARD_SIZE,
  );
}
