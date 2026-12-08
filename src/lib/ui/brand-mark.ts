// The "{wk}" mark as stroke paths on a 32x32 grid, so it never depends on a font being installed.
// src/app/icon.svg draws the same paths (a test keeps the two in step); the social card reuses them.

export const BRAND = { lime: "#B8F400", ink: "#0b0d0c" } as const;

export const WK_MARK = {
  viewBox: "0 0 32 32",
  strokeWidth: 2.6,
  paths: [
    // {
    "M6 6.5C4.3 6.5 4.3 7.8 4.3 9.6V13.8C4.3 15.2 3.7 16 2.5 16C3.7 16 4.3 16.8 4.3 18.2V22.4C4.3 24.2 4.3 25.5 6 25.5",
    // w: tall outer strokes, low middle peak, so it stays a "w" at 16px
    "M8 11.5L10.2 24.5L12.4 17L14.6 24.5L16.8 11.5",
    // k
    "M19.4 6.5V24.5M25 11.5L19.4 18.6M21.4 16.3L25.4 24.5",
    // }
    "M26 6.5C27.7 6.5 27.7 7.8 27.7 9.6V13.8C27.7 15.2 28.3 16 29.5 16C28.3 16 27.7 16.8 27.7 18.2V22.4C27.7 24.2 27.7 25.5 26 25.5",
  ],
} as const;
