// Decorative inline icons. Always paired with visible text, so they are aria-hidden.
import type { CheckIcon } from "@/lib/ui/content";

type IconName =
  | "octagon"
  | "triangle"
  | "check"
  | "question"
  | "info"
  | "copy"
  | "link"
  | "x"
  | "send"
  | "clipboard"
  | "chevron"
  | CheckIcon;

const PATHS: Record<IconName, string> = {
  octagon: "M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86L7.86 2zM12 8v4m0 4h.01",
  triangle: "M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4m0 4h.01",
  check: "M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3",
  question: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3m.08 4h.01",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4m0-4h.01",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  link: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  x: "M4 4l16 16M20 4 4 20",
  send: "M22 2 11 13M22 2l-7 20-4-9-9-4z",
  clipboard: "M9 4h6v3H9zM9 5H6v16h12V5h-3",
  chevron: "m6 9 6 6 6-6",
  // "What we check" cards
  key: "M7.5 20a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM10.7 12.3 21 2M17 6l3 3M14.5 8.5l2 2",
  snowflake: "M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9.5 3.5 12 5l2.5-1.5M9.5 20.5 12 19l2.5 1.5M3.5 10.5 5 12l-1.5 2.5M20.5 10.5 19 12l1.5 2.5",
  puzzle:
    "M4 8h3.5a2 2 0 1 1 4 0H15v3.5a2 2 0 1 1 0 4V19h-3.5a2 2 0 1 0-4 0H4v-3.5a2 2 0 1 0 0-4z",
  droplet: "M12 2.7 6.3 8.4a8 8 0 1 0 11.4 0z",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2",
  people:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
};

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
