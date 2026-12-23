// Plain-words definitions behind the dotted words on the page: one sentence each, no jargon, no promises.
export const TERMS = {
  mint_authority: "Mint authority is the right to create more of a token, which shrinks everyone else's share.",
  freeze_authority: "Freeze authority is the right to lock a token in your wallet, so you cannot send or sell it.",
  token_2022:
    "Token-2022 extensions are extra powers built into a token, such as a fee on every transfer or an address that can move anyone's tokens.",
  liquidity: "Liquidity is the money waiting in the trading pools: with little of it, one sale can crash the price.",
  pool: "A pool is a shared pot of two tokens that people trade against, run by a program instead of an exchange.",
  holder_concentration:
    "Holder concentration is how much of the supply the biggest wallets own: if a few hold most of it, they decide the price.",
  impersonation: "Impersonation is a token borrowing the name of a famous person, brand or coin it has nothing to do with.",
  rug_pull:
    "A rug pull is when the creators take the money out of the pool or dump their own tokens, leaving everyone else with something nobody will buy.",
} as const;

export type TermId = keyof typeof TERMS;
