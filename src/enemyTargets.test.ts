import { describe, expect, it } from "vitest";
import {
  act,
  createRun,
  currentUnit,
  endTurn,
  enemyIntent,
  initialProgress,
  type Run,
} from "./game";

// Order: pip, e0 (Crypt rat), miso, clover, e1 (Moss slime).
function atMiso(seed = 1) {
  const progress = { ...initialProgress(), catLevels: { miso: 3 } };
  let run = createRun(progress, ["miso", "pip", "clover"], seed);
  for (const unit of [...run.party, ...run.enemies]) unit.hp = unit.maxHp = 500;
  while (currentUnit(run)!.id !== "miso") run = endTurn(run);
  return run;
}
const target = (run: Run, id: string) =>
  enemyIntent(
    run,
    run.enemies.find((e) => e.id === id)!,
  )?.targetId;
const nextRound = (run: Run) => {
  const { round } = run;
  while (run.round === round) run = endTurn(run);
  return run;
};

describe("Taunt redirects enemy attacks only", () => {
  it("leaves a curse on the cat it had chosen", () => {
    let run = atMiso();
    run.enemies[1]!.plan = { kind: "curse", targetId: "pip" };
    run = act(run, "taunt", "miso");
    expect(target(run, "e1")).toBe("pip");
    run = endTurn(endTurn(run));
    expect(run.log.join(" ")).toContain("Moss slime curses Pursian");
  });

  it("moves the attacks still pending in the round to Miso", () => {
    let run = atMiso();
    run.enemies[1]!.plan = { kind: "attack", targetId: "pip" };
    run = act(run, "taunt", "miso");
    expect(target(run, "e1")).toBe("miso");
  });

  it("targets Miso next round with an enemy that had already attacked", () => {
    let run = atMiso();
    expect(target(run, "e0")).toBeUndefined();
    run = act(run, "taunt", "miso");
    expect(target(run, "e0")).toBeUndefined();
    run = nextRound(run);
    // The new round starts on Pursian, before the rat acts.
    expect(target(run, "e0")).toBe("miso");
    const before = run.log.length;
    run = endTurn(run);
    expect(run.log.slice(before).join(" ")).toContain("Crypt rat hits Miso");
  });

  it("keeps the targets of the round when Taunt expires during it", () => {
    let run = nextRound(act(atMiso(), "taunt", "miso"));
    run.enemies[1]!.plan = { kind: "attack", targetId: "miso" };
    while (currentUnit(run)!.id !== "miso") run = endTurn(run);
    expect(run.tauntId).toBeUndefined();
    expect(target(run, "e1")).toBe("miso");
  });

  it("never aims a benefit at a cat", () => {
    for (let seed = 1; seed <= 20; seed++) {
      let run = act(atMiso(seed), "taunt", "miso");
      for (let i = 0; i < 12; i++) {
        for (const enemy of run.enemies)
          if (enemy.plan?.allyId) {
            expect(enemy.plan.targetId).toBeUndefined();
            expect(run.enemies.map((e) => e.id)).toContain(enemy.plan.allyId);
          }
        run = endTurn(run);
      }
    }
  });
});

describe("enemies choose their targets when the round starts", () => {
  it("shows every enemy still to act, and none that already did", () => {
    const run = createRun(initialProgress(), ["miso", "pip", "clover"], 1);
    expect(run.enemies.every((e) => enemyIntent(run, e))).toBe(true);
    const after = endTurn(run);
    expect(enemyIntent(after, after.enemies[0]!)).toBeUndefined();
    expect(after.enemies[1]!.plan).toEqual(run.enemies[1]!.plan);
  });

  it("picks a new cat on its turn when the chosen one has fallen", () => {
    const run = atMiso();
    run.enemies[1]!.plan = { kind: "attack", targetId: "clover" };
    run.party.find((c) => c.id === "clover")!.hp = 0;
    expect(target(run, "e1")).toBeUndefined();
    const after = endTurn(run);
    expect(after.log.join(" ")).toMatch(/Moss slime hits (Miso|Pursian)/);
  });

  it("loses a benefit whose ally has fallen", () => {
    const run = atMiso();
    run.enemies[1]!.plan = { kind: "ward", allyId: "e0" };
    run.enemies[0]!.hp = 0;
    const after = endTurn(endTurn(run));
    expect(after.log.join(" ")).toContain(
      "Moss slime has no one left to help.",
    );
    expect(after.enemies.every((e) => e.guard === 0)).toBe(true);
  });
});
