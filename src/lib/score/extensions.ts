// Token-2022 mint extensions beyond the ones with their own rules (permanent delegate, transfer hook, transfer
// fee). Each extension a token creator can use against holders is flagged; extensions we do not know are
// flagged too, so a new kind of trap can never read as "no red flags" (see computeVerdict).
import type { MintSecurity } from "@/lib/solana/mint";
import { regulatedIssuer } from "./regulated";
import type { Signal } from "./types";

/** Extensions handled elsewhere or harmless to holders (metadata, groups, the confidential fee companion). */
const HANDLED_OR_BENIGN: ReadonlySet<string> = new Set([
  "transferFeeConfig",
  "permanentDelegate",
  "transferHook",
  "metadataPointer",
  "tokenMetadata",
  "groupPointer",
  "groupMemberPointer",
  "tokenGroup",
  "tokenGroupMember",
  "confidentialTransferFeeConfig",
  "defaultAccountState", // judged on its state below
  "nonTransferable",
  "pausableConfig",
  "confidentialTransferMint",
  "interestBearingConfig",
  "scaledUiAmountConfig",
  "mintCloseAuthority",
]);

const has = (mint: MintSecurity, name: string) => mint.extensions.includes(name);

/** Every extension signal for a mint. Empty for SPL Token mints. */
export function extensionRules(mint: MintSecurity): Signal[] {
  if (!mint.isToken2022) return [];
  const out: Signal[] = [];

  if (has(mint, "defaultAccountState") && mint.defaultAccountState !== "initialized") {
    out.push({
      id: "default_frozen",
      severity: "critical",
      label:
        mint.defaultAccountState === "frozen"
          ? "New token accounts start frozen"
          : "Default account state could not be read",
      detail:
        "Every new holder's account starts frozen until an authority thaws it, so a buyer may be unable to sell or move the token.",
    });
  }
  if (has(mint, "nonTransferable")) {
    out.push({
      id: "non_transferable",
      severity: "critical",
      label: "This token cannot be transferred",
      detail: "Non-transferable tokens cannot be sent or sold. Anything bought cannot be moved again.",
    });
  }
  if (has(mint, "pausableConfig")) {
    out.push({
      id: "pausable",
      severity: "critical",
      label: mint.paused === true ? "Transfers are paused right now" : "Transfers can be paused",
      detail: "An authority can pause every transfer of this token at any time, which stops all selling.",
    });
  }
  if (has(mint, "confidentialTransferMint")) {
    out.push({
      id: "confidential_transfers",
      severity: "warn",
      label: "Confidential transfers are enabled",
      detail: "Balances and transfer amounts can be hidden, so holder concentration and token movements cannot be fully checked.",
    });
  }
  if (has(mint, "interestBearingConfig") || has(mint, "scaledUiAmountConfig")) {
    out.push({
      id: "ui_amount_authority",
      severity: "warn",
      label: "Displayed balances can be changed by an authority",
      detail:
        "This token has an interest or scaling setting that wallets use to display balances. Holdings can look larger or smaller than what the pools actually trade.",
    });
  }
  if (has(mint, "mintCloseAuthority")) {
    out.push({
      id: "mint_close_authority",
      severity: "info",
      label: "The mint account can be closed",
      detail: "An authority can close the mint once its supply is zero. This does not affect tokens already held.",
    });
  }
  const unknown = [...new Set(mint.extensions.filter((e) => !HANDLED_OR_BENIGN.has(e)))];
  if (unknown.length > 0) {
    out.push({
      id: "unknown_extension",
      severity: "warn",
      label: `Token-2022 extension we do not evaluate: ${unknown.slice(0, 3).join(", ")}${unknown.length > 3 ? "…" : ""}`,
      detail: "This mint uses an extension our checks do not cover, so we cannot say what it lets the creator do.",
    });
  }

  // An allowlisted regulated issuer keeps these controls on purpose: reported, but as info.
  const regulated = regulatedIssuer(mint.mint);
  if (regulated) {
    return out.map((s) => ({
      ...s,
      severity: "info" as const,
      detail: `${s.detail} Held by ${regulated.issuer} (regulated issuer).`,
    }));
  }
  return out;
}
