import {
  CRIT_MULTIPLIER,
  GUARD_TURNS,
  MISS_CHANCE,
  evadeChance,
} from "../progression";
import { type Unit, type Run, type EnemyPlan } from "./model";
import { ENEMY_TRAITS } from "./data";

export const clone = <T>(value: T): T => structuredClone(value);

export function units(run: Run): Unit[] {
  return [...run.party, ...run.enemies];
}

/** Seeded mulberry32 step: advances `seed` and returns a number in [0, 1). */
function mulberry32(seed: number): [next: number, value: number] {
  const next = (seed + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [next, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

/** Seeded generator: the same seed always gives the same marks. */
export function random(run: Run): number {
  const [next, value] = mulberry32(run.rng);
  run.rng = next;
  return value;
}

/** A separate stream for Relic offers. */
export function relicRandom(run: Run): number {
  const [next, value] = mulberry32(run.relicRng);
  run.relicRng = next;
  return value;
}

/** A separate stream for Trinket drops. */
export function dropRandom(run: Run): number {
  const [next, value] = mulberry32(run.dropRng);
  run.dropRng = next;
  return value;
}

/** A separate stream for crits, misses and evasion, so they never disturb the marks. */
export function critRandom(run: Run): number {
  const [next, value] = mulberry32(run.critRng);
  run.critRng = next;
  return value;
}

export function rollCrit(run: Run, actor: Unit): boolean {
  // A Trinket only adds to a chance that exists: crits off stays off.
  const chance = run.party.some((u) => u.id === actor.id)
    ? run.critChance && run.critChance + actor.critBonus
    : run.enemyCritChance;
  return chance > 0 && critRandom(run) * 100 < chance;
}

/** Rolls a miss (attacker) and then an evasion (target); undefined if the hit lands. */
export function rollAvoid(
  run: Run,
  target: Unit,
): "miss" | "evade" | undefined {
  if (!run.luck) return undefined;
  if (critRandom(run) * 100 < MISS_CHANCE) return "miss";
  if (critRandom(run) * 100 < evadeChance(target.initiative)) return "evade";
  return undefined;
}

export function pickLiving(run: Run, group: Unit[]): Unit | undefined {
  const living = group.filter((u) => u.hp > 0);
  return living[Math.floor(random(run) * living.length)];
}

/** Single source of truth for what an enemy will do in the current round. */
export function planEnemyAction(run: Run, actor: Unit): EnemyPlan {
  const allies = run.enemies.filter((u) => u.hp > 0);
  const ally = allies
    .filter((u) => u.id !== actor.id)
    .sort((a, b) => b.maxHp - a.maxHp)[0];
  const wounded = allies
    .filter((u) => u.hp < u.maxHp)
    .sort((a, b) => b.maxHp - b.hp - (a.maxHp - a.hp))[0];
  const kind = ENEMY_TRAITS[actor.name]?.cycle?.[(run.round % 3) as 0 | 1 | 2];
  if (kind === "heal" && wounded && (run.roomUses[actor.id + ":heal"] ?? 0) < 2)
    return { kind, allyId: wounded.id };
  if ((kind === "inspire" || kind === "ward") && ally)
    return { kind, allyId: ally.id };
  if (kind === "mirror" || kind === "rally") return { kind };
  // Taunt draws attacks, never curses.
  if (kind === "curse")
    return { kind, targetId: pickLiving(run, run.party)?.id };
  const taunter = run.party.find((u) => u.hp > 0 && u.id === run.tauntId);
  return taunter
    ? { kind: "attack", targetId: taunter.id, redirected: true }
    : { kind: "attack", targetId: pickLiving(run, run.party)?.id };
}

/** As a round starts, every enemy declares what it will do and to whom. */
export function planRound(run: Run) {
  for (const e of run.enemies) if (e.hp > 0) e.plan = planEnemyAction(run, e);
}

export function setOrder(run: Run) {
  run.order = units(run)
    .filter((u) => u.hp > 0)
    .sort((a, b) => b.initiative - a.initiative || a.id.localeCompare(b.id))
    .map((u) => u.id);
  run.turn = 0;
}

/** Fallen enemies leave the initiative queue at once; cats stay so they can be revived. */
export function dropFallenEnemies(run: Run) {
  const fallen = new Set(run.enemies.filter((u) => u.hp <= 0).map((u) => u.id));
  const before = run.turn;
  run.turn -= run.order.filter((id, i) => i < before && fallen.has(id)).length;
  run.order = run.order.filter((id) => !fallen.has(id));
}

export function currentUnit(run: Run) {
  return units(run).find((u) => u.id === run.order[run.turn]);
}

export function clearEffects(unit: Unit) {
  unit.guard =
    unit.guardTurns =
    unit.fury =
    unit.furyTurns =
    unit.curse =
    unit.curseTurns =
    unit.reflect =
    unit.reflectTurns =
      0;
}

export function prepareRoom(unit: Unit) {
  clearEffects(unit);
  unit.cooldowns = {};
  const p = unit.passives;
  unit.guard = p.openingGuard;
  unit.guardTurns = p.openingGuard > 0 ? 2 : 0;
  unit.iceArmor = p.iceArmor;
  unit.iceCharges = p.iceCharges;
  unit.reactiveHeal = p.reactiveHeal;
  unit.reactiveHealCharges = p.reactiveHealCharges;
  unit.openingAttack = p.openingAttack;
}

/** Snack bag: heals as the room opens. */
export function roomSnack(run: Run, unit: Unit) {
  const amount = Math.min(unit.roomHeal, unit.maxHp - unit.hp);
  if (unit.hp <= 0 || amount <= 0) return;
  unit.hp += amount;
  run.events.push({ type: "heal", targetId: unit.id, amount });
  run.log.push(
    `${unit.name} has a snack: +${amount} HP (${unit.hp}/${unit.maxHp} HP).`,
  );
}

export function beginTurn(run: Run) {
  const actor = currentUnit(run);
  if (!actor || actor.hp <= 0) return;
  for (const key of Object.keys(actor.cooldowns)) {
    actor.cooldowns[key] = Math.max(0, actor.cooldowns[key]! - 1);
    if (actor.cooldowns[key] === 0) {
      delete actor.cooldowns[key];
      const ability = actor.abilities.find(
        (a) => (a.cooldownGroup ?? a.id) === key,
      );
      if (ability)
        run.events.push({
          type: "ready",
          targetId: actor.id,
          name: ability.name,
        });
    }
  }
  // Protection matters between turns, so it advances as its unit begins one.
  if (actor.guardTurns > 0 && --actor.guardTurns === 0) {
    actor.guard = 0;
    run.log.push(`${actor.name}'s Guard fades.`);
  }
  if (actor.reflectTurns > 0 && --actor.reflectTurns === 0) actor.reflect = 0;
  if (run.tauntId === actor.id) {
    delete run.tauntId;
    run.log.push(`${actor.name}'s taunt ends at the start of their turn.`);
  }
}

/** Inspired and curse change what a unit does, so they last through its turn. */
function finishTurn(run: Run) {
  const actor = currentUnit(run);
  if (!actor || actor.hp <= 0) return;
  if (actor.furyTurns > 0 && --actor.furyTurns === 0) actor.fury = 0;
  if (actor.curseTurns > 0 && --actor.curseTurns === 0) {
    actor.curse = 0;
    run.log.push(`${actor.name} is no longer cursed.`);
  }
}

export function advance(run: Run) {
  finishTurn(run);
  run.uses = {};
  run.turn++;
  if (run.turn >= run.order.length) {
    run.round++;
    run.ap = run.maxAp;
    setOrder(run);
    planRound(run);
  }
  beginTurn(run);
}

export function guard(
  run: Run,
  target: Unit,
  power: number,
  turns = GUARD_TURNS,
  replaces = false,
) {
  const active = target.guard > 0 && target.guardTurns > 0;
  // A curse lowers the shields a cat receives, too.
  // Shields never add. Casting a shield skill again sets its current amount;
  // a side shield (taunt, relic, ward) keeps the stronger one.
  const kept = active && !replaces ? target.guard : 0;
  target.guard = Math.max(kept, power - target.curse, 0);
  target.guardTurns = turns;
  run.log.push(
    `${target.name} ${active ? "restores" : "gains"} a ${target.guard} shield for ${turns} turns.`,
  );
}

export function fury(run: Run, target: Unit, power: number, turns = 3) {
  const active = target.furyTurns > 0;
  // Always the new cast's amount, less a curse still on the receiver.
  target.fury = Math.max(0, power - target.curse);
  target.furyTurns = turns;
  run.log.push(
    `${target.name} ${active ? "renews" : "gains"} Inspired +${target.fury} for ${turns} turns.`,
  );
}

/**
 * `actor` heals `target` with `power` (a curse on the target lowers it): rolls a
 * critical, restores HP up to the maximum and records the event. Returns the HP
 * restored and the healing power after crit and curse.
 */
export function healUnit(run: Run, actor: Unit, target: Unit, power: number) {
  const crit = rollCrit(run, actor);
  const amount = Math.max(
    0,
    (crit ? Math.ceil(power * CRIT_MULTIPLIER) : power) +
      target.healed -
      target.curse,
  );
  const healed = Math.min(target.maxHp - target.hp, amount);
  target.hp += healed;
  run.events.push({
    type: "heal",
    targetId: target.id,
    amount: healed,
    ...(crit ? { crit } : {}),
  });
  if (crit)
    run.log.push(`${actor.name} lands a critical heal on ${target.name}!`);
  return { healed, amount };
}
