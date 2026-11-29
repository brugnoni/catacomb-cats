import { ENEMY_TRAITS } from "./data";
import {
  type Unit,
  type Run,
  type EnemyPlanKind,
  type EnemyIntent,
} from "./model";
import {
  units,
  healUnit,
  pickLiving,
  planEnemyAction,
  currentUnit,
  advance,
  guard,
  fury,
} from "./state";
import {
  abilityUnavailableReason,
  abilityTargetUnavailableReason,
} from "./abilities";
import { hurt } from "./damage";
import { settleRoom } from "./room";

export const INTENT_LABELS: Record<EnemyPlanKind, string> = {
  attack: "Attack",
  curse: "Curse",
  heal: "Heal an ally",
  inspire: "Inspire an ally",
  ward: "Shield an ally",
  mirror: "Raise Mirror spores",
  rally: "Rally",
};

/** What this enemy declared for the round, until it acts. */
export function enemyIntent(run: Run, enemy: Unit): EnemyIntent | undefined {
  const { plan } = enemy;
  if (run.status !== "combat" || enemy.hp <= 0 || !plan) return undefined;
  return {
    ...plan,
    label: INTENT_LABELS[plan.kind],
    targetId: run.party.find((u) => u.hp > 0 && u.id === plan.targetId)?.id,
  };
}

/** True if the current cat can still use at least one skill on some valid target. */
export function canAct(run: Run, actor: Unit): boolean {
  const targets = [actor.id, ...units(run).map((u) => u.id)];
  return actor.abilities.some(
    (ability) =>
      !abilityUnavailableReason(run, ability) &&
      targets.some((id) => !abilityTargetUnavailableReason(run, ability, id)),
  );
}

export function resolveEnemies(run: Run) {
  if (run.party.every((u) => u.hp <= 0)) {
    settleRoom(run);
    return;
  }
  let safety = 0;
  while (run.status === "combat" && safety++ < 100) {
    const actor = currentUnit(run);
    if (!actor || actor.hp <= 0) {
      advance(run);
      continue;
    }
    const isCat = run.party.some((u) => u.id === actor.id);
    if (isCat && canAct(run, actor)) return;
    if (isCat)
      run.log.push(
        run.ap > 0
          ? `${actor.name} passes: no usable skills left this turn.`
          : `${actor.name} automatically passes: no shared AP remain.`,
      );
    if (run.enemies.some((u) => u.id === actor.id)) {
      const firstEvent = run.events.length;
      const firstLine = run.log.length;
      const plan = actor.plan ?? planEnemyAction(run, actor);
      const ally = run.enemies.find((u) => u.hp > 0 && u.id === plan.allyId);
      const hostile = plan.kind === "attack" || plan.kind === "curse";
      // A cat that fell before this turn is replaced now; an attack asks Taunt first.
      const victim = hostile
        ? (run.party.find((u) => u.hp > 0 && u.id === plan.targetId) ??
          (plan.kind === "attack"
            ? run.party.find((u) => u.hp > 0 && u.id === run.tauntId)
            : undefined) ??
          pickLiving(run, run.party))
        : undefined;
      if (plan.allyId && !ally) {
        // A benefit is lost with its ally.
        run.log.push(`${actor.name} has no one left to help.`);
      } else if (plan.kind === "heal") {
        run.roomUses[actor.id + ":heal"] =
          (run.roomUses[actor.id + ":heal"] ?? 0) + 1;
        const { healed } = healUnit(
          run,
          actor,
          ally!,
          Math.max(0, 6 + actor.fury - actor.curse),
        );
        run.log.push(
          `${actor.name} heals ${ally!.name}: +${healed} HP (${ally!.hp}/${ally!.maxHp}).`,
        );
      } else if (plan.kind === "inspire") {
        fury(run, ally!, Math.max(0, 2 - actor.curse), 2);
      } else if (plan.kind === "ward") {
        guard(run, ally!, Math.max(0, 5 + actor.fury - actor.curse), 2);
      } else if (plan.kind === "mirror") {
        if (actor.reflectTurns === 0) actor.reflect = 2;
        actor.reflectTurns = 2;
        run.log.push(
          `${actor.name} raises Mirror spores: reflect ${actor.reflect} damage for 2 turns (does not stack).`,
        );
      } else if (plan.kind === "curse") {
        const power = Math.max(
          0,
          (ENEMY_TRAITS[actor.name]?.curse ?? 1) - actor.curse,
        );
        victim!.curse = Math.max(victim!.curse, power);
        victim!.curseTurns = 2;
        run.log.push(
          `${actor.name} curses ${victim!.name}: -${power} to all skill output for 2 turns (active -${victim!.curse}).`,
        );
      } else if (plan.kind === "rally") {
        fury(run, actor, Math.max(0, 2 - actor.curse), 3);
      } else {
        hurt(run, actor, victim!, actor.abilities[0]!);
      }
      if (run.events.length === firstEvent)
        run.events.push({ type: "act", targetId: actor.id });
      for (const event of run.events.slice(firstEvent)) {
        event.actorId = actor.id;
        event.round = run.round;
      }
      run.events[firstEvent]!.lines = run.log.slice(firstLine);
      delete actor.plan;
      if (settleRoom(run)) return;
    }
    advance(run);
  }
}
