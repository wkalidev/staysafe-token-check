// Keyboard moves inside a tab list (WAI-ARIA tabs pattern). Pure: the component moves the focus.

/** The tab a key press goes to from `index`, or null when the key does nothing. Arrows wrap around. */
export function tabForKey(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
