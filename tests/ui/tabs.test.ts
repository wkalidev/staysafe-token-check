import { describe, expect, it } from "vitest";
import { tabForKey } from "@/lib/ui/tabs";

describe("tabForKey", () => {
  it("moves with the arrows, wrapping at both ends", () => {
    expect(tabForKey("ArrowRight", 0, 4)).toBe(1);
    expect(tabForKey("ArrowRight", 3, 4)).toBe(0);
    expect(tabForKey("ArrowLeft", 0, 4)).toBe(3);
  });

  it("jumps with Home and End", () => {
    expect(tabForKey("Home", 2, 4)).toBe(0);
    expect(tabForKey("End", 1, 4)).toBe(3);
  });

  it("leaves every other key alone", () => {
    for (const key of ["Tab", "Enter", " ", "ArrowDown", "a"]) expect(tabForKey(key, 1, 4)).toBeNull();
    expect(tabForKey("End", 0, 0)).toBeNull();
  });
});
