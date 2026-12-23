import { ImageResponse } from "next/og";
import { ATTRIBUTION } from "@/lib/api/check";
import { SITE_URL } from "@/lib/site";
import { BRAND, WK_MARK } from "@/lib/ui/brand-mark";
import type { ReportCard } from "@/lib/ui/report-card";
import { SOCIAL_CARD_SIZE } from "./social-card";

// The watch report as a 1200x630 share image. Every string is a text node: the renderer draws text, never markup.
// Uses the font bundled with next/og; token text was reduced to glyphs that font has (see imageSafeText).

const INK = "#12110e";
const PAPER = "#f1ece1";
const MUTED = "#a9a294";
const RULE = "#34312a";

export function reportImage(card: ReportCard, headers: Record<string, string>) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "48px 72px",
          backgroundColor: INK,
          color: PAPER,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 26, color: MUTED }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <svg width={52} height={52} viewBox={WK_MARK.viewBox}>
              <g fill="none" stroke={BRAND.lime} strokeWidth={WK_MARK.strokeWidth} strokeLinecap="round" strokeLinejoin="round">
                {WK_MARK.paths.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
            </svg>
            <span style={{ color: PAPER }}>Watch report</span>
          </div>
          <span>{card.date}</span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginTop: 32, borderTop: `2px dashed ${RULE}`, paddingTop: 28 }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 660 }}>
            <span style={{ fontSize: card.name.length > 16 ? 56 : 72, lineHeight: 1.05, letterSpacing: -2 }}>{card.name}</span>
            <span style={{ fontSize: 26, color: MUTED, marginTop: 12 }}>
              {card.symbol ? `${card.symbol} · Mint ${card.mint}` : `Mint ${card.mint}`}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              border: `5px solid ${card.tone}`,
              borderRadius: 10,
              padding: "12px 26px",
              color: card.tone,
              fontSize: 44,
              letterSpacing: 2,
              transform: "rotate(-4deg)",
              marginTop: 10,
            }}
          >
            {card.stamp}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", marginTop: 28, flexGrow: 1 }}>
          {card.reasons.length === 0 ? (
            <span style={{ fontSize: 30, color: MUTED }}>None of our automated checks fired.</span>
          ) : (
            card.reasons.map((reason, i) => (
              <div key={reason} style={{ display: "flex", gap: 22, fontSize: 28, padding: "9px 0", borderBottom: `1px solid ${RULE}` }}>
                <span style={{ color: MUTED }}>{`0${i + 1}`}</span>
                <span>{reason}</span>
              </div>
            ))
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: MUTED }}>
          <span>{`${SITE_URL.replace(/^https:\/\//, "")} · read only, not financial advice`}</span>
          <span>{ATTRIBUTION}</span>
        </div>
      </div>
    ),
    { ...SOCIAL_CARD_SIZE, headers },
  );
}
