// Which reason leads a short list. A borrowed famous name is the clearest warning a reader can act on, so when a
// token triggers the impersonation rules, that reason always comes first; the rest follow by severity. Ordering
// only: no rule, severity or verdict depends on it.
import type { Severity, SignalId } from "./types";

export const IMPERSONATION_SIGNAL_IDS: ReadonlySet<SignalId> = new Set(["impersonation", "copycat_name"]);

/** The labels those rules use, so reasons stored without their id (feed records) can be recognized too. */
export const IMPERSONATION_LABEL = "Name copies a well-known person/brand — common scam pattern";
export const MIXED_SCRIPT_LABEL = "Name mixes look-alike letters from different alphabets";
export const COPYCAT_LABEL = "Uses the name of a known asset, but this is not its official mint";
const IMPERSONATION_LABELS: ReadonlySet<string> = new Set([IMPERSONATION_LABEL, MIXED_SCRIPT_LABEL, COPYCAT_LABEL]);

const SEVERITY_RANK: Record<Severity, number> = { critical: 0, warn: 1, info: 2 };

export function isImpersonationReason(reason: { id?: string; label: string }): boolean {
  return reason.id !== undefined
    ? IMPERSONATION_SIGNAL_IDS.has(reason.id as SignalId)
    : IMPERSONATION_LABELS.has(reason.label);
}

/** Impersonation reasons first, then critical, warn, info. Stable within each group. */
export function prioritizeReasons<T extends { severity: Severity; label: string; id?: string }>(reasons: readonly T[]): T[] {
  const rank = (r: T) => (isImpersonationReason(r) ? -1 : SEVERITY_RANK[r.severity]);
  return [...reasons].sort((a, b) => rank(a) - rank(b));
}
