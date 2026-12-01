# Catacomb Cats: accepted decisions and behavior

Checked against the code on 2026-11-29. If a note here disagrees with the code, the code wins; fix the note. Working rules are in `CLAUDE.md`, the code layout in `docs/ARCHITECTURE.md`, vocabulary in `GLOSSARY.md`.

## The game

A party of cats explores a dungeon turn by turn, brings back loot and spends it at camp. The tone mixes a cosy shelter (**The Burrow**) with dark catacombs. Desktop browser game, English and Spanish. The generic dashboard look and cats drawn with CSS were explicitly rejected.

There are five cats and the player picks three: Miso (Vanguard), Luna (Mystic), Pursian (Scout), Mei (Healer) and Tuntun (Brawler). **Internal ids do not follow the visible names** (Mei is `clover`, Pursian is `pip`, Tuntun is `ember`); never rename them, since training, equipment and saves depend on them.

Flow: camp → three rooms → victory or defeat → camp. In The Catacombs the first room has two enemies, the second three, and the last The Hollow King with two companions. Ascension can add reinforcements.

## Combat rules to preserve

- One initiative queue with living cats and enemies. The party shares 6 AP per round.
- A 1 AP skill can be used up to three times per own turn, a 2 AP skill up to twice. Some skills have tighter limits (Moon blessing: once per turn).
- At 0 AP the turn ends, cats without AP are skipped, enemies act and control returns to the next playable turn. A new round refills AP.
- **Auto pass:** a cat with AP but no usable skill ends its turn by itself (`canAct()`).
- Invalid attempts consume no AP, uses or cooldowns. The engine validates and the UI explains.
- Timed effects count only the **affected unit's own turns**, never per End turn click of others. Guard, reflection, Taunt and cooldowns advance when its turn **starts**; Inspired and curses count down when its turn **ends**, so they work during that turn (a cat that blesses itself spends one count on that same turn). Guard on Mei follows Mei's turns even when Miso casts it.
- **Guard** lasts 3 turns (`GUARD_TURNS`; Pocket lantern adds one to the shields its wearer casts). Shields never add. Casting Nine lives sets the amount and duration of the new cast, even if weaker; it is refused on a full-duration shield unless the new one is stronger. A side shield (Stand behind me, Shield stance, an enemy ward) never lowers a stronger one. A fully consumed shield can be applied again.
- **Inspired** (Moon blessing; internally `fury`, never shown as "Fury") improves damage, healing and Guard, not AP, taunt or another blessing. A recast sets both the amount and the duration of the new cast, minus any curse on the receiver. A full-duration effect blocks an accidental repeat.
- Single-target healing is refused on a full-HP cat; group healing when every living ally is full.
- **Curse** lowers the damage, healing and shields the cursed cat gives **and** the healing, shields and Inspired it receives (minimum 0). It lasts two of that cat's turns; a new one refreshes the duration and the stronger penalty stays, never added.
- **Mei lifts curses:** Healing purr and Circle of renewal clear the curse on whom they heal, and can be cast on a cursed ally at full HP.
- **Lifesteal:** Flame paw, Sweeping embers and Dagger line heal the caster for 30% of the damage that reaches HP, per target, rounded up, never from armor or shields nor above maximum HP. Critical hits do not raise the percentage.
- **Piercing (Needle strike)** ignores armor, Guard and Ice Ward and spends no charges or shield.
- **Dagger line** (1 AP, power 5, once per turn, cooldown 1): hits the target for 100%, the next living enemy to its right for 50% and the one after for 35% (`LINE_FALLOFF`). Armor and shields reduce each hit. It never hits enemies in front of the target.
- Damage order, shared by resolution and preview (`damagePreview()`): modified power → armor → Ice Ward → Guard → HP lost, including reactive healing.
- An attack keeps its living enemy target during the same cat turn.

### Enemy plans, Taunt and intent

- When each round starts, every enemy declares what it will do and to whom (`planRound`, seeded by `Run.rng`): attacks and curses pick a random living cat, support picks an ally. An enemy that has acted shows no target until the next round.
- If the chosen cat falls first, another is drawn on the enemy's turn. If the chosen ally falls first, the benefit is lost.
- **Taunt** (Stand behind me, which also gives Miso a 5 shield) moves the **pending attacks** to Miso, and attacks declared while it lasts aim at him; curses and benefits keep their target. It ends at Miso's next turn start. Support skills ignore Taunt.
- `enemyIntent()` previews the declared plan. Threads are red toward an attacked cat, green toward a helped ally and violet for a curse, and the target's name is written above the enemy.
- Enemy behavior is data in `ENEMY_TRAITS` (`src/engine/data.ts`): a cycle by `round % 3` (an attack when there is no one to act on), armor, opening shield and curse power. Roles include armored tanks, fast attackers, attack buffs, curses, protection, reflection (fixed return damage, never reflected again) and ally healing limited to twice per room.

### Luck

- Every hit and heal (cats and enemies) has a 10% critical chance (`BASE_CRIT_CHANCE`), ×1.5, rounded up, before armor. Hearth ranks 6 and 8 add +5% each for cats; some Relics and Trinkets add more. Each target of an area attack rolls separately.
- In the real game each hit also has a 5% miss chance (`MISS_CHANCE`), and the target evades 1% per initiative point above 12, at most 12%. Healing, shields and blessings never miss.
- Luck uses `Run.critRng`, so it never disturbs marks. The engine, tests and simulator run with luck off or fixed, so **measured balance does not include misses or evasion**.

## Skills

| Cat     | Theme            | Skills                                                             |
| ------- | ---------------- | ------------------------------------------------------------------ |
| Miso    | Knight           | Valiant slash, Nine lives, Stand behind me                         |
| Luna    | Moon             | Moon bolt, Moon blessing, Moonwell                                 |
| Pursian | Rogue            | Claw strike, Dagger line, Needle strike                            |
| Mei     | Herbs and hearth | Thorn swipe, Healing purr, Circle of renewal, Return to the hearth |
| Tuntun  | Fire             | Cinder jab, Flame paw, Sweeping embers                             |

Rank 3 unlocks:

| Cat     | Unlock and limits                                                                                                                                           |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Miso    | Stand behind me: Taunt, 2 AP, once per turn.                                                                                                                |
| Luna    | Moonwell: 1 AP, +2 current AP and +2 maximum per round for that room, once per room.                                                                        |
| Mei     | Circle of renewal: heals all living allies, 3 AP, once per turn, no cooldown. Also Return to the hearth: revives a fallen ally at 60% HP, rounded up, 3 AP. |
| Pursian | Needle strike: 2 AP, ignores armor and shields, once per turn.                                                                                              |
| Tuntun  | Sweeping embers: 3 AP, power 8, all living enemies, once per turn, cooldown 1.                                                                              |

- **Only Mei's revive has a two-turn cooldown**, not shared with her heals. Used on turn N, it is blocked on N+1 and N+2. The revived cat acts from the next round.
- **Tuntun:** Cinder jab has no cooldown. Flame paw (power 24, 3 AP) has cooldown 1 and must deal more damage per AP than repeating Cinder jab (tested).
- Cooldowns count the owner's turn starts and reset between rooms.
- Nine lives costs 1 AP.

Base HP: Miso 40, Luna 30, Pursian 40, Mei 36, Tuntun 42. Tuntun's initiative is 12.

## Progression

`src/progression.ts` is the single source for the engine, FAQ and camp texts.

- **Training:** eight ranks per cat costing 20, 30, 50, 70, 90, 110, 130 and 150 gold. Rank 3 unlocks the signature skill, rank 5 a passive and rank 8 improves it. The camp shows only the next rank ("Next rank N · …"); the FAQ shows all eight.
- **Passives:** Miso and Tuntun start each room with a shield (4 → 6 and 3 → 5). Luna's Ice Ward reduces the next 3 incoming attacks by 2 (4 charges at rank 8). Mei's Soothing Spirit recovers 2 HP when an attack hurts her, 3 times per room (5 at rank 8). Pursian's first damaging skill of each room gets +2 power (+3 at rank 8).
- **Mastery:** every 150 banked XP is one level for all cats: +2 HP, and every third level +1 power of attacks, healing, Guard and blessings. Maximum 10. It does not change AP, taunt, revive percentage or passive values.
- **Hearth blessing:** eight ranks costing 20 + 20 × current rank. R1 +2 HP and +1 initiative; R2 +1 attack; R3 Second Wind (once per Run the first fallen cat rises at 40% HP); R4 +3 HP and +1 initiative; R5 +1 healing, Guard and Inspired; R6 +1 attack and +5% critical; R7 Second Wind at 60% and +3 HP; R8 +1 AP in the first round of each room and +5% critical.

## Trinkets and Relics

- **Trinkets:** 20, permanent, one per cat, equipped from the Bag. A cleared room before the boss drops one 50% of the time, the boss always; never a duplicate; once all are owned the drop is 20 gold. Never rename one: an unknown name invalidates the save. The Bag shows who wears each one, which cat it suits best and when it does nothing for its wearer. Rules that need care: Brave bell works strictly below half HP; Thorn ring only if the hit removes HP; Warm milk adds to skill healing, not lifesteal or room recovery.
- **Relics** (`src/engine/relics.ts`): 14, five with a drawback. Before each room up to three are offered and one must be picked. They last for that Run and never count toward Power. Companion Relics appear only with that cat in the party; Warm broth is never offered before the boss. Own generator (`Run.relicRng`).
- Offers and drops use a loot seed saved per Expedition until a Run there is won or lost, so retreating or reloading cannot re-roll them.

## Rooms, rewards and saves

- Room rewards: 40/30, 60/45 and 80/60 gold/XP (`ROOM_REWARD`), multiplied by the Expedition.
- Gold, XP and Trinkets are **carried loot**, banked the moment the boss falls. Trinkets found mid-Run cannot be equipped yet. Defeat, retreat or reload loses unbanked loot.
- After rooms one and two, surviving cats recover 33% of maximum HP (at least 8, `ROOM_HEAL`; Warm broth adds 20 points), the party gains +1 damage for the Run, and fallen cats rise at 25% HP without the extra recovery.
- Beating the boss heals and revives everyone and clears effects. A full-party defeat revives no one.
- Permanent progress is in `localStorage` under `catacomb-cats.progress.v1`. The active Run is never saved. It depends on origin, port and browser profile.
- An unreadable save is copied to `catacomb-cats.progress.backup`. The camp can **export and import** progress as a file. Keep migrations and validation.
- A local Run record (`catacomb-cats.runs`, last 1000) travels in the export. It has no screen and nothing is sent anywhere.
- **Burrow lantern easter egg:** ten quick clicks give +1000 gold and +1000 XP, at most five times. It is a testing shortcut.
- Skins: two extra color variants per cat, cosmetic only.

## Difficulty

- After the first boss victory, Ascension is fixed on entering from **Power** (`powerPoints()`): training ranks of the chosen party, plus Hearth rank, plus mastery level. Gold held does not change it.
- `tier = min(14, floor(Power / 3))`, 0 before the first victory. Enemy HP × (1 + 0.13 × tier); power + ceil(tier / 2); initiative + floor(tier / 4); one reinforcement per room from tier 10; armor + floor(tier / 8), at most 2. Numbers live in `DIFFICULTY_TUNING` and `tierFacts()`.
- Target: medium bot wins 75–85%, optimal bot 92–97%. Measurements are in `outputs/BALANCE_REPORT.md`; the simulator is `src/sim.ts`.

## Expeditions

Rank cap decision: `docs/adr/0001-rank-cap-per-expedition.md`.

- Three Expeditions of three rooms (`src/expeditions.ts`): The Catacombs, Moss Warrens and Bone Vault. The last two reuse sprites and enemy types with their own stats.
- **Unlock:** Moss Warrens after 3 wins in The Catacombs; Bone Vault after 5 in Moss Warrens. `Progress.expeditionWins` is the only source; the old `wins` field is read only to migrate.
- **Rank cap:** training and Hearth 4/6/8 and mastery 4/7/10 by the highest unlocked Expedition. Ranks already bought stay; spare gold and XP stay banked; effective mastery (so Power) is held to the cap.
- **Rewards:** ×1, ×1.5, ×2 per room. Repeating never pays less.
- **Ascension** is global, with no floor per Expedition. The picker shows Recommended Power (31 and 42 for the later two) as a warning, never a block.

## Battle interface

- A loading screen preloads battle art before a Run or practice (0.9 s minimum, 5 s maximum).
- After an action, play is replayed step by step: a round banner, then each enemy attacking on its own. A room where enemies act first shows "The enemies strike first!". Hover is locked meanwhile.
- While enemies play, an "Enemy turn" panel replaces the skills and shared AP, keeping the same height. It shows only the acting enemy and, once its hit lands, a short version of its log line (no numbers breakdown, no actor name). The combat log keeps the full line.
- Threads are not always on: the Threats button shows every pending plan (hover, focus or click to pin), and hovering or focusing a unit shows only what concerns it.
- Hovering or focusing a skill outlines its reachable targets in yellow, after a short delay if the cursor was already resting there.
- The turn button says "Pass to {next cat}", or "End turn" for the last one. AP is explained as shared. The chosen party and Expedition are remembered.
- Hits flash red and heals green on the card; a shield keeps a silver border; status icons show tooltips on hover or focus; cooldown badges sit above each cat; "ready", "MISS!" and "EVADED!" are announced.
- `src/abilityText.ts` writes each skill's type, target and a short sentence; durations are stated in turns.
- Accessibility (`tests/a11y.spec.ts`): named controls and 4.5 contrast in camp, offer and battle (background images are not measured); targets describe their HP; the latest log line is announced; focus moves to the Relic offer and the result.

## Tutorial and languages

- **Tutorial:** 12 steps, 4 in camp and 8 in a practice battle (first room, enemies at 60% HP and power 3, never saved). Steps with a `gate` advance when the player does the action. Offered on first visit after the language choice; the top-bar button replays it except during a real Run.
- **Languages:** the first visit asks for English or Spanish (`catacomb-cats.lang`, separate from progress); the top-bar menu changes it any time. Spanish terms: PV (HP), PA (AP), Guardia, Barrera de hielo, Hogar (Hearth), Madriguera (Burrow). How translation works: `docs/ARCHITECTURE.md`.

## Balance notes

Historical measurements, not re-measured for this document, and older than the longer Inspired and curses.

- **Current test floors** (`src/balance.test.ts`, medium bot, party at the Rank cap): Moss Warrens 33–70%, Bone Vault 40–70%. The Moss Warrens floor was lowered from 40% by decision: to 35% when Inspired and curses got longer (measured 35.4%, was 43.8%) and to 33% when a curse on the receiver started lowering Inspired.

- **Last balance round:** enemies +15% HP and +1 base power (Bone Vault +10% more HP). Saving AP between rounds was tried and dropped: no better decisions and 13% longer fights.
- At the Rank cap the medium bot won about 58% in Moss Warrens and 60% in Bone Vault. The goal "under 30% with the previous cap" was not met (about 71% and 52%) because Ascension rises with Power. The Catacombs at its cap is almost always won: it is the starting route.
- Rounds per room, level 1 without Ascension: about 3.3 / 5.2 / 6.9; at the cap with Ascension 10: about 5.2 / 7.4 / 9.7.
- **How to measure:** luck off and a greedy bot exaggerate differences between parties. Compare parties with luck on, 12 or more seeds and a width-3 planner (`optimalPlan(run, 3)`). Bots almost always win; absolute difficulty needs human games.
- **Not measured:** balance with Relics and the new Trinkets (the simulator picks no Relics). Long thread, Warm milk and Four-leaf clover looked weak.

## Visual state and limits

Backgrounds and atlases are generated raster pixel art, reviewed and integrated; art direction is in `public/art/ART_DIRECTION.md`. Pixel fonts are bundled. No accounts, server, telemetry or cloud. Mobile is not a target.

## Next work

1. Playtest balance with humans, including the longer Inspired and curses, and tune absolute difficulty step by step. Mei still spends about half her turns idle with the competent bot.
2. Recalibrate bots, enemies and the boss for Relics and Trinkets, and re-measure `outputs/BALANCE_REPORT.md`, which predates the current effect timing.
3. Decide whether the jump between Expeditions needs hardening, without touching the Ascension formula.
4. Own sprites and backgrounds for Moss Warrens and Bone Vault; more rooms per Expedition; optional unlock goals.
