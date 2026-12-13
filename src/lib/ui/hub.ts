// Pure helpers for the home page hub: identicons, relative times, the tip banner's memory and feed copy.
import type { Verdict } from "@/lib/score/types";
import type { FeedBadge, FeedFilter } from "@/lib/feed/query";

/** FNV-1a, 32 bit: stable and fast. Not for security, only to turn a mint into a picture. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export type Identicon = { hue: number; cells: boolean[] };

/**
 * A 5x5 picture made from the mint alone (never from token metadata or images): left half from the hash bits, mirrored
 * to the right, so the same mint always gets the same face and look-alike mints get different ones.
 */
export function identicon(mint: string): Identicon {
  const h = hash(mint);
  const h2 = hash(`${mint}#2`);
  const cells: boolean[] = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const source = col < 3 ? col : 4 - col;
      const bit = row * 3 + source;
      cells.push(((h2 >>> bit) & 1) === 1);
    }
  }
  if (!cells.some(Boolean)) cells[12] = true; // never blank
  return { hue: h % 360, cells };
}

/** "just now", "12 min ago", "3 h ago", "2 days ago". Future times (clock skew) read as "just now". */
export function relativeTime(iso: string, now: number): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (!Number.isFinite(seconds) || seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

export const TIP_STORAGE_KEY = "staysafe:tips-dismissed";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** True when the visitor closed the tips banner. Blocked or broken storage reads as "not dismissed". */
export function readTipsDismissed(storage: StorageLike | undefined): boolean {
  try {
    return storage?.getItem(TIP_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Remembers the choice when storage allows; otherwise it lasts for this page only. */
export function writeTipsDismissed(storage: StorageLike | undefined): void {
  try {
    storage?.setItem(TIP_STORAGE_KEY, "1");
  } catch {
    // Storage blocked (private mode, quota): nothing to do.
  }
}

/** Short safety tips for the banner. Facts about scams, never promises about a token. */
export const SAFETY_TIPS = [
  "If the dev can still mint, they can print new tokens and sell them into your buy.",
  "A frozen balance cannot be sold. Check the freeze authority before you buy.",
  "Famous name, wrong mint: copies borrow brands and celebrities to look official.",
  "Thin liquidity means a small sale can crash the price, including yours.",
  "When ten wallets hold most of the supply, they decide the price.",
  "A pool created minutes ago has no history. Wait, or size your buy accordingly.",
  "No one legit will DM you a mint to buy. Paste it here first.",
] as const;

export const FEED_TABS: { id: FeedFilter; label: string }[] = [
  { id: "latest", label: "Latest" },
  { id: "flagged", label: "Flagged" },
  { id: "ok", label: "No major red flags" },
  { id: "impersonation", label: "Impersonation" },
];

/** Short verdict text for pills; the full wording stays on the check page. */
export const VERDICT_PILL: Record<Verdict, string> = {
  high_risk: "High risk",
  caution: "Caution",
  looks_ok: "No major red flags",
  unknown: "Not enough data",
};

export const BADGE_TEXT: Record<FeedBadge, string> = { new: "NEW", hot: "HOT", impersonation: "IMPERSONATION" };

export const EMPTY_FEED: Record<FeedFilter, string> = {
  latest: "No tokens in the feed yet. Checks run on this page and the daily scout fill it: paste a mint above to add one.",
  flagged: "Nothing flagged in the feed right now. That can change with the next new pool.",
  ok: "No token in the feed passed every check yet.",
  impersonation: "No impersonation attempts in the feed right now.",
};

/** Display name for a feed token. Names are hostile text: callers render this as text, never as HTML. */
export function feedTokenName(item: { name: string | null; symbol: string | null; nameHidden: boolean }): string {
  if (item.nameHidden) return "Name hidden (it contained a link)";
  return item.name ?? item.symbol ?? "Unnamed token";
}
