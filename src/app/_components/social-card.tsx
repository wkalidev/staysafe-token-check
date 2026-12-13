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

// The site's dark theme: warm near-black, off-white text, lime as the one signal.
const INK = "#12110e";
const PAPER = "#f1ece1";
const MUTED = "#a9a294";
const RULE = "#34312a";

export function socialCard(headers?: Record<string, string>) {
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
          backgroundColor: INK,
          color: PAPER,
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
          <div style={{ fontSize: 28, color: MUTED }}>{HERO.kicker}</div>
          <div style={{ fontSize: 92, lineHeight: 1.05, letterSpacing: -2, marginTop: 20 }}>{HERO.title}</div>
          <div style={{ fontSize: 36, lineHeight: 1.3, color: MUTED, marginTop: 24, maxWidth: 1040 }}>
            {SOCIAL_CARD_SUBLINE}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            borderTop: `1px solid ${RULE}`,
            paddingTop: 24,
            fontSize: 24,
            color: MUTED,
          }}
        >
          {SOCIAL_CARD_FOOTER}
        </div>
      </div>
    ),
    { ...SOCIAL_CARD_SIZE, headers },
  );
}
