import { describe, expect, it } from "vitest";
import { shortLine } from "./battleView";

describe("shortLine", () => {
  it("drops the breakdown and the name already in the panel title", () => {
    expect(
      shortLine(
        "Crypt rat hits Luna: 9 damage (9 attack power, 0 armor; 21/30 HP).",
        "Crypt rat",
      ),
    ).toBe("Hits Luna: 9 damage.");
  });
  it("keeps the name of anyone else", () => {
    expect(shortLine("Mei reflects 2 damage (4/9 HP).", "Crypt rat")).toBe(
      "Mei reflects 2 damage.",
    );
  });
});
