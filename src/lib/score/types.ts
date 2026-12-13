export type Verdict = "high_risk" | "caution" | "looks_ok" | "unknown";

export type Severity = "critical" | "warn" | "info";

export type SignalId =
  | "mint_authority_active"
  | "freeze_authority_active"
  | "permanent_delegate"
  | "transfer_hook"
  | "transfer_fee"
  | "transfer_fee_authority"
  | "default_frozen"
  | "non_transferable"
  | "pausable"
  | "confidential_transfers"
  | "ui_amount_authority"
  | "mint_close_authority"
  | "unknown_extension"
  | "low_liquidity"
  | "implausible_pools"
  | "new_pool"
  | "high_volume_to_liquidity"
  | "holder_concentration"
  | "holders_unchecked"
  | "holders_unavailable"
  | "copycat_name"
  | "impersonation"
  | "not_listed"
  | "not_a_mint"
  | "mint_data_unavailable"
  | "market_data_unavailable";

/** One observed fact. `label` is a plain statement, `detail` explains why it matters. */
export type Signal = {
  id: SignalId;
  severity: Severity;
  label: string;
  detail: string;
};

// Wording rule: describe what was checked, never promise safety.
// "looks_ok" only means none of our checks fired; it is not a guarantee.
export const VERDICT_TEXT: Record<Verdict, { title: string; note: string }> = {
  high_risk: {
    title: "High risk",
    note: "At least one critical risk signal was found.",
  },
  caution: {
    title: "Caution",
    note: "Several warning signals were found. Look closer before interacting.",
  },
  looks_ok: {
    title: "No major red flags found (not a guarantee)",
    note: "None of our automated checks fired. This is not an audit and does not rule out risk.",
  },
  unknown: {
    title: "Not enough data",
    note: "Some data could not be loaded or the token has no market data, so no verdict was given.",
  },
};
