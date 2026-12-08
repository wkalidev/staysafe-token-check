import { describe, expect, it } from "vitest";
import { THEME_SCRIPT, THEME_STORAGE_KEY } from "@/lib/ui/theme-script";

function run(stored: string | null | Error, initial = "dark"): string {
  const document = { documentElement: { dataset: { theme: initial } as Record<string, string> } };
  const localStorage = {
    getItem(key: string) {
      expect(key).toBe(THEME_STORAGE_KEY);
      if (stored instanceof Error) throw stored;
      return stored;
    },
  };
  new Function("document", "localStorage", THEME_SCRIPT)(document, localStorage);
  return document.documentElement.dataset.theme ?? "";
}

describe("THEME_SCRIPT", () => {
  it("applies a saved light theme", () => {
    expect(run("light")).toBe("light");
  });
  it("applies a saved dark theme", () => {
    expect(run("dark", "light")).toBe("dark");
  });
  it("keeps the dark default with nothing saved", () => {
    expect(run(null)).toBe("dark");
  });
  it("ignores unexpected stored values", () => {
    expect(run('"><img src=x onerror=alert(1)>')).toBe("dark");
  });
  it("survives blocked storage", () => {
    expect(run(new Error("SecurityError"))).toBe("dark");
  });
  it("is a fixed string with no markup that could end the script tag", () => {
    expect(THEME_SCRIPT).not.toMatch(/<\/?script/i);
    expect(THEME_SCRIPT).not.toContain("${");
  });
});
